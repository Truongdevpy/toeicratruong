// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { api, setAuthToken } from './api';
import { AUTH_SESSION_KEY, cancelNavigationRequests, LEARNER_DATA_CHANGED, REQUEST_FAILED, SESSION_EXPIRED } from './apiRequest';

afterEach(() => {
  cancelNavigationRequests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

it('converts fetch network failure into a friendly error with status 0', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  try {
    await api.getMe();
    expect.unreachable('Expected api.getMe() to reject');
  } catch (err: any) {
    expect(err.status).toBe(0);
    expect(err.statusCode).toBe(0);
    expect(err.isNetworkError).toBe(true);
    expect(err.message).toContain('Không thể kết nối tới máy chủ');
  }
});

it('rethrows AbortError without wrapping as generic network error', async () => {
  const abortErr = new DOMException('The operation was aborted', 'AbortError');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr));
  await expect(api.getMe()).rejects.toMatchObject({ name: 'AbortError' });
});

it('times out while reading a JSON body, even with a caller signal', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => new Promise(() => {}) }));
  const pending = expect(api.getDashboardOverview(new AbortController().signal))
    .rejects.toMatchObject({ status: 0, isTimeout: true });
  await vi.advanceTimersByTimeAsync(30000);
  await pending;
});

it('times out a credential request instead of leaving login pending', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  const pending = expect(api.login({ email: 'learner@example.test', password: 'test' }))
    .rejects.toMatchObject({ isTimeout: true });
  await vi.advanceTimersByTimeAsync(15_000);
  await pending;
});

it('keeps payment check timeouts inside the checkout flow', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  const notice = vi.fn();
  window.addEventListener(REQUEST_FAILED, notice);
  try {
    const pending = expect(api.checkOrderNow(12)).rejects.toMatchObject({ isTimeout: true });
    await vi.advanceTimersByTimeAsync(30_000);
    await pending;
    expect(notice).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener(REQUEST_FAILED, notice);
  }
});

it('gives AI calls 45 seconds, and route transitions cancel reads while allowing writes to finish', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  const ai = api.chatWithTutor({ message: 'Check my answer.' });
  const aiError = expect(ai).rejects.toMatchObject({ isTimeout: true });
  const reading = expect(api.getDashboardOverview()).rejects.toMatchObject({ name: 'AbortError' });
  cancelNavigationRequests();
  await reading;
  const settled = vi.fn();
  void ai.catch(settled);
  await vi.advanceTimersByTimeAsync(44999);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await aiError;
});

it('expires the current token once, while a login 401 stays within the form', async () => {
  const expired = vi.fn();
  window.addEventListener(SESSION_EXPIRED, expired, { once: true });
  localStorage.setItem('toeic_token', 'old-token');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ detail: 'Phiên không hợp lệ' }, { status: 401 })));
  await expect(api.login({ email: 'a@example.test', password: 'test' })).rejects.toMatchObject({ status: 401 });
  expect(localStorage.getItem('toeic_token')).toBe('old-token');
  await Promise.allSettled([api.getDashboardOverview(), api.getLearningPath()]);
  expect(localStorage.getItem('toeic_token')).toBeNull();
  expect(expired).toHaveBeenCalledTimes(1);
});

it('keeps a new session when an old request returns 401 and emits refresh after a saved attempt', async () => {
  let sendResponse!: (response: Response) => void;
  localStorage.setItem('toeic_token', 'old-token');
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise((resolve) => { sendResponse = resolve; }))
    .mockResolvedValue(Response.json({ status: 'success', attempt_id: 5 })));
  const old = expect(api.getDashboardOverview()).rejects.toMatchObject({ status: 401 });
  localStorage.setItem('toeic_token', 'new-token');
  sendResponse(Response.json({}, { status: 401 }));
  await old;
  expect(localStorage.getItem('toeic_token')).toBe('new-token');

  const changed = vi.fn();
  window.addEventListener(LEARNER_DATA_CHANGED, changed, { once: true });
  await api.submitPracticeAnswer({ question_id: 'practice-1', selected_option: 'A' });
  expect(changed).toHaveBeenCalledTimes(1);
});

it('includes the session cookie and retires only the cookie session that received a 401', async () => {
  localStorage.setItem(AUTH_SESSION_KEY, 'cookie-session');
  const fetchMock = vi.fn().mockResolvedValue(Response.json({}, { status: 401 }));
  vi.stubGlobal('fetch', fetchMock);
  const expired = vi.fn();
  window.addEventListener(SESSION_EXPIRED, expired, { once: true });
  await expect(api.getDashboardOverview()).rejects.toMatchObject({ status: 401 });
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include' });
  expect(localStorage.getItem(AUTH_SESSION_KEY)).toBeNull();
  expect(expired).toHaveBeenCalledOnce();
});

it('requests cookie login and ignores an old 401 after the browser session changes', async () => {
  let expireOldRequest!: (response: Response) => void;
  const fetchMock = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { expireOldRequest = resolve; }))
    .mockResolvedValueOnce(Response.json({ session: 'cookie', user: { id: 9 } }))
    .mockResolvedValueOnce(Response.json({ id: 9 }));
  vi.stubGlobal('fetch', fetchMock);
  localStorage.setItem(AUTH_SESSION_KEY, 'old-cookie-session');
  const oldRequest = expect(api.getDashboardOverview()).rejects.toMatchObject({ status: 401 });

  const login = await api.login({ email: 'learner@example.test', password: 'test' });
  expect(login.session).toBe('cookie');
  expect(fetchMock.mock.calls[1][1]).toMatchObject({
    credentials: 'include',
    headers: { 'X-Toeic-Session': 'refresh-v1' },
  });
  setAuthToken(login.access_token);
  const revision = localStorage.getItem(AUTH_SESSION_KEY);
  expect(revision).not.toBe('old-cookie-session');
  expect(revision).toBeTruthy();
  expect(localStorage.getItem('toeic_token')).toBeNull();

  expireOldRequest(Response.json({}, { status: 401 }));
  await oldRequest;
  expect(localStorage.getItem(AUTH_SESSION_KEY)).toBe(revision);
  await api.getMe();
  const profileHeaders = new Headers(fetchMock.mock.calls[2][1].headers);
  expect(profileHeaders.has('Authorization')).toBe(false);
  expect(profileHeaders.has('X-Toeic-Session')).toBe(false);
});

it('uses a friendly failure notice without returning a raw server traceback', async () => {
  const notices: CustomEvent[] = [];
  window.addEventListener(REQUEST_FAILED, (event) => notices.push(event as CustomEvent), { once: true });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ detail: 'Traceback raw data' }, { status: 500 })));
  await expect(api.getLearningPath()).rejects.toMatchObject({ message: 'Máy chủ đang gặp lỗi. Vui lòng thử lại.', status: 500 });
  expect(notices[0].detail).toMatchObject({ canRetry: true });
});

it('shares one cookie rotation across concurrent expired requests and retries them once', async () => {
  localStorage.setItem(AUTH_SESSION_KEY, 'browser-session');
  let refreshed = false;
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/auth/refresh')) {
      refreshed = true;
      return new Response(null, { status: 204 });
    }
    return refreshed ? Response.json({ id: 9 }) : Response.json({}, { status: 401 });
  });
  vi.stubGlobal('fetch', fetchMock);
  await expect(Promise.all([api.getMe(), api.getDashboardOverview()])).resolves.toEqual([{ id: 9 }, { id: 9 }]);
  const renewals = fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'));
  expect(renewals).toHaveLength(1);
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/refresh$/), expect.objectContaining({
    credentials: 'include', method: 'POST', headers: expect.objectContaining({ 'X-Toeic-Session': 'refresh-v1' }),
  }));
  expect(localStorage.getItem(AUTH_SESSION_KEY)).toBe('browser-session');
  expect(fetchMock).toHaveBeenCalledTimes(5);
});

it('keeps the current cookie session on a temporary renewal failure', async () => {
  localStorage.setItem(AUTH_SESSION_KEY, 'browser-session');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(Response.json({}, { status: 503 })));
  await expect(api.getMe()).rejects.toMatchObject({ status: 503 });
  expect(localStorage.getItem(AUTH_SESSION_KEY)).toBe('browser-session');
});

it('retries a late 401 with the refreshed cookie without rotating a second time', async () => {
  localStorage.setItem(AUTH_SESSION_KEY, 'browser-session');
  let finishOldRequest!: (response: Response) => void;
  const fetchMock = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { finishOldRequest = resolve; }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json({ id: 9 }))
    .mockResolvedValueOnce(Response.json({ id: 10 }));
  vi.stubGlobal('fetch', fetchMock);

  const dashboard = api.getDashboardOverview();
  await expect(api.getMe()).resolves.toEqual({ id: 9 });
  finishOldRequest(Response.json({}, { status: 401 }));
  await expect(dashboard).resolves.toEqual({ id: 10 });
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
  expect(localStorage.getItem(AUTH_SESSION_KEY)).toBe('browser-session');
});
