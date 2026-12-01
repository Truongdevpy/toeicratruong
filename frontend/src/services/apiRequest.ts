import { apiErrorMessage } from './apiErrors';
import { backendUrl } from './backendUrl';
import { reportClientEvent } from '../monitoring';

export const SESSION_EXPIRED = 'toeic:session-expired';
export const SESSION_REFRESHED = 'toeic:session-refreshed';
export const REQUEST_FAILED = 'toeic:request-failed';
export const LEARNER_DATA_CHANGED = 'toeic:learner-data-changed';
const TOKEN_KEY = 'toeic_token';
export const AUTH_SESSION_KEY = 'toeic_session_revision';
export const AUTH_REFRESH_KEY = 'toeic_session_refresh';
let memoryToken: string | null = null;
export function readSessionRevision(): string | null {
  try { return localStorage.getItem(AUTH_SESSION_KEY); } catch { return null; }
}

export function readSessionRefresh(revision: string | null): string | null {
  if (!revision) return null;
  try {
    const value = localStorage.getItem(AUTH_REFRESH_KEY);
    return value?.startsWith(`${revision}:`) ? value : null;
  } catch { return null; }
}
const navigationReads = new Set<AbortController>();

const credentialEndpoint = /^\/auth\/(login|register|demo|google|forgot-password|verify-otp|reset-password|logout|refresh)$/;
const sessionEndpoint = /^\/auth\/(login|register|demo|google|reset-password|change-password|logout-other-devices|email-change\/confirm)$/;
const aiEndpoint = /^\/(assess$|assessment\/analyze$|ai-tutor\/chat$|sw\/(grade-|shadowing-(ai-audio|evaluate))|placement-test\/submit$|admin\/gemini-keys\/test$)|(?:\/ai[-/]|\/generate-ai-|\/explain-question|\/pronounce)/;
const learnerMutation = /^\/(auth\/(update-profile|avatar)|onboarding\/(survey|submit|skip)|placement-test\/submit|learning-path\/(recalculate|node\/\d+\/update)|(?:mock-tests|tests)\/[^/]+\/submit|practice\/(submit-answer|flashcards\/review)|vocabulary\/review|dictation\/submit-attempt|history\/record-questions?|sw\/grade-test|rewards\/(claim-daily|redeem-vip|earn-reward)|leaderboard\/sync-exp|ai-tutor\/memory)$/;

export function getAuthToken(): string | null {
  if (memoryToken) return memoryToken;
  if (import.meta.env.MODE !== 'test') {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage is unavailable */ }
    return null;
  }
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function setAuthToken(token?: string): void {
  memoryToken = token || null;
  if (import.meta.env.MODE === 'test' && token) localStorage.setItem(TOKEN_KEY, token);
  else {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage is unavailable */ }
  }
  try { localStorage.setItem(AUTH_SESSION_KEY, crypto.randomUUID()); } catch { /* storage is unavailable */ }
}

export function removeAuthToken(): void {
  memoryToken = null;
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage is unavailable */ }
}

export function cancelNavigationRequests(): void {
  for (const controller of navigationReads) controller.abort();
  navigationReads.clear();
}

export function expireAuthSession(token: string): void {
  if (token && token !== getAuthToken()) return;
  removeAuthToken();
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
    localStorage.removeItem(AUTH_REFRESH_KEY);
  } catch { /* storage is unavailable */ }
  window.dispatchEvent(new Event(SESSION_EXPIRED));
}

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly isNetworkError: boolean;

  constructor(message: string, readonly status: number, readonly data?: unknown, readonly isTimeout = false) {
    super(message);
    this.name = 'ApiRequestError';
    this.statusCode = status;
    this.isNetworkError = status === 0;
  }
}

function isBackupInProgress(status: number, data: unknown): boolean {
  return status === 503 && data !== null && typeof data === 'object'
    && 'code' in data && data.code === 'BACKUP_IN_PROGRESS';
}

function failureMessage(status: number, data: unknown): string {
  if (isBackupInProgress(status, data)) return apiErrorMessage(data, 'Hệ thống đang tạo bản sao lưu. Vui lòng thử lại.');
  if (status >= 500) return 'Máy chủ đang gặp lỗi. Vui lòng thử lại.';
  if (status === 403) return apiErrorMessage(data, 'Bạn chưa có quyền truy cập tính năng này.');
  if (status === 401) return apiErrorMessage(data, 'Vui lòng đăng nhập để tiếp tục.');
  return apiErrorMessage(data, 'Yêu cầu chưa thành công. Vui lòng kiểm tra và thử lại.');
}

export interface RequestFailureNotice { message: string; canRetry: boolean; refreshSession?: boolean }

let pendingRefresh: { revision: string; request: Promise<void> } | undefined;

function withCookieLock<T>(action: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return navigator.locks
    ? navigator.locks.request('toeic-auth-cookie', { signal }, action)
    : action();
}

function refreshCookieSession(revision: string, previousRefresh: string | null): Promise<void> {
  if (pendingRefresh?.revision === revision) return pendingRefresh.request;
  const signal = AbortSignal.timeout(10_000);
  const request = withCookieLock(async () => {
    for (let attempt = 0; ; attempt += 1) {
      if (revision !== readSessionRevision()) throw new DOMException('Session changed', 'AbortError');
      if (previousRefresh !== readSessionRefresh(revision)) return;
      try {
        await requestApi<void>('/auth/refresh', { method: 'POST', signal, suppressFailureNotice: true });
        if (revision === readSessionRevision()) {
          try { localStorage.setItem(AUTH_REFRESH_KEY, `${revision}:${crypto.randomUUID()}`); } catch {}
          window.dispatchEvent(new Event(SESSION_REFRESHED));
        }
        return;
      } catch (error) {
        if (!(error instanceof ApiRequestError) || error.status !== 409 || attempt >= 2) throw error;
        // Browsers without Web Locks can receive a collision until the winning response sets its cookie.
        await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
      }
    }
  }, signal).finally(() => {
    if (pendingRefresh?.request === request) pendingRefresh = undefined;
  });
  pendingRefresh = { revision, request };
  return request;
}

export async function requestApi<T>(
  endpoint: string,
  { suppressFailureNotice = false, ...options }: RequestInit & { suppressFailureNotice?: boolean } = {},
  responseType: 'json' | 'blob' = 'json',
): Promise<T> {
  const path = endpoint.split('?')[0];
  const token = getAuthToken();
  const sessionRevision = readSessionRevision();
  const sessionRefresh = readSessionRefresh(sessionRevision);
  const headers: Record<string, string> = { Accept: responseType === 'blob' ? '*/*' : 'application/json' };
  const writesSessionCookie = sessionEndpoint.test(path);
  if (writesSessionCookie || path === '/auth/refresh') headers['X-Toeic-Session'] = 'refresh-v1';
  if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json; charset=utf-8';
  if (token) headers.Authorization = `Bearer ${token}`;
  for (const [name, value] of new Headers(options.headers)) {
    const existing = Object.keys(headers).find((key) => key.toLowerCase() === name);
    headers[existing || name] = value;
  }
  const method = (options.method ?? 'GET').toUpperCase();
  const read = method === 'GET' || method === 'HEAD';
  const controller = new AbortController();
  const navigationRead = read && path !== '/auth/me';
  const cancel = () => controller.abort();
  if (navigationRead) navigationReads.add(controller);
  if (options.signal?.aborted) cancel();
  else options.signal?.addEventListener('abort', cancel, { once: true });
  const timeoutMs = responseType === 'blob'
    ? 120_000
    : credentialEndpoint.test(path)
      ? 15_000
      : !read && aiEndpoint.test(path)
        ? 45_000
        : 30_000;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    cancel();
  }, timeoutMs);
  let abortRead: (() => void) | undefined;
  try {
    const aborted = new Promise<never>((_, reject) => {
      abortRead = () => reject(new DOMException('Request cancelled', 'AbortError'));
      if (controller.signal.aborted) abortRead();
      else controller.signal.addEventListener('abort', abortRead, { once: true });
    });
    const execute = async () => {
      if (controller.signal.aborted) throw new DOMException('Request cancelled', 'AbortError');
      const response = await fetch(backendUrl(`/api${endpoint}`), { ...options, credentials: 'include', headers, signal: controller.signal });
      if (response.ok && responseType === 'blob') return { response, data: await response.blob() };
      if (response.status === 204) return { response, data: undefined };
      const data = response.ok ? await response.json() : await response.json().catch(() => undefined);
      return { response, data };
    };
    // Login and registration must not wait behind a stale refresh lock from a
    // previous browser session. Refresh/logout remain serialized because they
    // rotate or revoke the current cookie.
    const send = () => (path === '/auth/refresh' || path === '/auth/logout')
      ? withCookieLock(execute, controller.signal)
      : execute();
    let { response, data } = await Promise.race([send(), aborted]);
    if (response.status === 401 && !credentialEndpoint.test(path) && !(headers.Authorization || headers.authorization)
      && !token && sessionRevision && sessionRevision === readSessionRevision()
      && !(options.body instanceof ReadableStream)) {
      try {
        await Promise.race([refreshCookieSession(sessionRevision, sessionRefresh), aborted]);
      } catch (error) {
        if (error instanceof ApiRequestError && (error.status === 401 || error.status === 404)
          && sessionRevision === readSessionRevision()) expireAuthSession('');
        throw error;
      }
      if (sessionRevision !== readSessionRevision()) throw new DOMException('Session changed', 'AbortError');
      ({ response, data } = await Promise.race([send(), aborted]));
    }
    if (!response.ok) {
      if (response.status === 401 && !credentialEndpoint.test(path)) {
        if (token && headers.Authorization === `Bearer ${token}`) expireAuthSession(token);
        else if (!token && sessionRevision && sessionRevision === readSessionRevision()) expireAuthSession('');
      }
      throw new ApiRequestError(failureMessage(response.status, data), response.status, data);
    }
    if (token === getAuthToken() && sessionRevision === readSessionRevision() && data && data.status !== 'error' && (
      (!read && learnerMutation.test(path)) ||
      (path === '/payments/create-order' && data.order?.status === 'COMPLETED') ||
      (path.startsWith('/payments/check-now/') && data.is_completed)
    )) {
      window.dispatchEvent(new Event(LEARNER_DATA_CHANGED));
    }
    return data as T;
  } catch (cause) {
    if (!timedOut && (controller.signal.aborted || (cause as Error)?.name === 'AbortError')) throw cause;
    const error = cause instanceof ApiRequestError ? cause : new ApiRequestError(
      timedOut
        ? `Máy chủ phản hồi quá ${timeoutMs / 1000} giây. Vui lòng thử lại.`
        : 'Không thể kết nối tới máy chủ hoặc đọc phản hồi. Vui lòng thử lại.',
      0, undefined, timedOut,
    );
    reportClientEvent('api_failure', { name: path, status: error.status });
    if (!suppressFailureNotice && token === getAuthToken() && sessionRevision === readSessionRevision() && !isBackupInProgress(error.status, error.data)
      && (error.status === 0 || error.status === 403 || error.status >= 500)) {
      window.dispatchEvent(new CustomEvent<RequestFailureNotice>(REQUEST_FAILED, {
        detail: { message: error.message, canRetry: read && error.status !== 403, refreshSession: path === '/auth/me' },
      }));
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (abortRead) controller.signal.removeEventListener('abort', abortRead);
    options.signal?.removeEventListener('abort', cancel);
    navigationReads.delete(controller);
  }
}
