// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { chatService } from './chatService';

afterEach(() => {
  chatService.disconnect();
  vi.unstubAllGlobals();
});

it('sends the latest chat token in an authentication frame after opening', () => {
  const socket = { onopen: () => {}, readyState: 0, send: vi.fn(), close: vi.fn() };
  const WebSocketMock = Object.assign(vi.fn(function MockSocket(_url: string) { return socket; }), {
    CONNECTING: 0,
    OPEN: 1,
  });
  vi.stubGlobal('WebSocket', WebSocketMock);

  chatService.init('first-session');
  chatService.setToken('current-session');
  const url = new URL(WebSocketMock.mock.calls[0][0]);
  expect(url.pathname).toBe('/api/chat/ws');
  expect(url.search).toBe('');
  expect(socket.send).not.toHaveBeenCalled();

  socket.readyState = WebSocketMock.OPEN;
  socket.onopen();
  expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ type: 'authenticate', token: 'current-session' }));

  chatService.setToken('next-session');
  expect(socket.send).toHaveBeenLastCalledWith(JSON.stringify({ type: 'authenticate', token: 'next-session' }));
});

it('reopens an existing guest connection after cookie login', () => {
  const guest = { onopen: () => {}, readyState: 0, send: vi.fn(), close: vi.fn() };
  const authenticated = { onopen: () => {}, readyState: 0, send: vi.fn(), close: vi.fn() };
  const WebSocketMock = Object.assign(vi.fn()
    .mockImplementationOnce(function () { return guest; })
    .mockImplementationOnce(function () { return authenticated; }), { CONNECTING: 0, OPEN: 1 });
  vi.stubGlobal('WebSocket', WebSocketMock);
  const unsubscribe = chatService.onNewMessage(vi.fn());
  try {
    chatService.reconnectForSession();
    expect(guest.close).toHaveBeenCalledOnce();
    expect(WebSocketMock).toHaveBeenCalledTimes(2);
    expect(new URL(WebSocketMock.mock.calls[1][0]).search).toBe('');
    authenticated.readyState = WebSocketMock.OPEN;
    authenticated.onopen();
    expect(authenticated.send).not.toHaveBeenCalled();
  } finally {
    unsubscribe();
  }
});
