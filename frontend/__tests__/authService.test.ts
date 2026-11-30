import {
  getSession,
  logout,
  login,
  register,
  requestPasswordReset,
} from '../src/services/authService';
import { request } from '../src/services/api';

const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = fetchMock;
  fetchMock.mockReset();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});
const response = (data: object, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => data,
});
function csrf() {
  fetchMock.mockResolvedValueOnce(response({ csrfToken: 'test-csrf' }));
}

it('uses a CSRF handshake and cookie-backed session for login', async () => {
  csrf();
  fetchMock.mockResolvedValueOnce(
    response({
      user: {
        id: '000000000000000000000008',
        email: 'person@example.com',
        name: 'Person',
        role: 'tenant',
      },
    }),
  );
  expect((await login(' person@example.com ', 'fixture-password')).id).toBe(
    '000000000000000000000008',
  );
  expect(fetchMock.mock.calls[1][1]).toMatchObject({
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-CSRFToken': 'test-csrf',
      Origin: new URL(fetchMock.mock.calls[1][0]).origin,
    },
    body: JSON.stringify({
      email: 'person@example.com',
      password: 'fixture-password',
    }),
  });
});
it('rejects missing users in successful HTTP responses', async () => {
  csrf();
  fetchMock.mockResolvedValueOnce(response({}));
  await expect(login('person@example.com', 'fixture-password')).rejects.toThrow(
    'invalid sign-in',
  );
});
it('accepts only the reset API delivery contract', async () => {
  csrf();
  fetchMock.mockResolvedValueOnce(response({ delivery: 'console' }, 202));
  await expect(requestPasswordReset('person@example.com')).resolves.toBe(
    'console',
  );
  csrf();
  fetchMock.mockResolvedValueOnce(response({ message: 'ok' }));
  await expect(requestPasswordReset('person@example.com')).rejects.toThrow(
    'did not confirm',
  );
});
it('reports network errors and backend failures', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('network'));
  await expect(request('/auth/csrf/')).rejects.toThrow(
    'Unable to reach LeaseGuard',
  );
  fetchMock.mockResolvedValueOnce(
    response({ detail: 'Email is not configured.' }, 503),
  );
  await expect(request('/auth/password-reset/')).rejects.toThrow(
    'Email is not configured.',
  );
});
it('times out stalled requests', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementationOnce(
    (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () =>
          reject(new Error('aborted')),
        );
      }),
  );
  await Promise.all([
    expect(request('/auth/csrf/')).rejects.toThrow('timed out'),
    jest.advanceTimersByTimeAsync(120000),
  ]);
});

it('registers with CSRF, trimmed identity fields, and unchanged passwords', async () => {
  const details = {
    role: 'landlord' as const,
    name: ' Person ',
    email: ' person@example.com ',
    password: ' Password-583! ',
    confirmPassword: ' Password-583! ',
  };
  csrf();
  fetchMock.mockResolvedValueOnce(
    response(
      {
        user: {
          id: '000000000000000000000009',
          name: 'Person',
          role: 'landlord',
          email: 'person@example.com',
        },
      },
      201,
    ),
  );
  expect((await register(details)).id).toBe('000000000000000000000009');
  expect(fetchMock.mock.calls[1][0]).toContain('/auth/register/');
  expect(fetchMock.mock.calls[1][1]).toMatchObject({
    method: 'POST',
    credentials: 'include',
    headers: { 'X-CSRFToken': 'test-csrf' },
    body: JSON.stringify({
      ...details,
      name: 'Person',
      email: 'person@example.com',
    }),
  });
  csrf();
  fetchMock.mockResolvedValueOnce(response({}));
  await expect(register(details)).rejects.toThrow('did not confirm');
});

it('restores only a valid server session and treats only 401 as signed out', async () => {
  const user = {
    id: '000000000000000000000001',
    email: 'tenant@example.com',
    name: 'Tenant',
    role: 'tenant',
  };
  fetchMock.mockResolvedValueOnce(response({ user }));
  await expect(getSession()).resolves.toEqual(user);
  expect(fetchMock.mock.calls[0][1].credentials).toBe('include');
  fetchMock.mockResolvedValueOnce(response({ detail: 'Please sign in.' }, 401));
  await expect(getSession()).resolves.toBeNull();
  fetchMock.mockResolvedValueOnce(response({}, 503));
  await expect(getSession()).rejects.toThrow();
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await expect(getSession()).rejects.toThrow('Unable to reach');
});
it.each(['admin', undefined, 1])('rejects an untrusted role %s', async role => {
  csrf();
  fetchMock.mockResolvedValueOnce(
    response({
      user: {
        id: '000000000000000000000001',
        email: 'a@example.com',
        name: 'A',
        role,
      },
    }),
  );
  await expect(login('a@example.com', 'password')).rejects.toThrow(
    'invalid sign-in',
  );
});
it.each([1, 'not-an-object-id'])('rejects an invalid ObjectId %s', async id => {
  csrf();
  fetchMock.mockResolvedValueOnce(
    response({
      user: {
        id,
        email: 'a@example.com',
        name: 'A',
        role: 'tenant',
      },
    }),
  );
  await expect(login('a@example.com', 'password')).rejects.toThrow(
    'invalid sign-in',
  );
});
it('preserves legacy null roles and posts logout with a fresh CSRF token', async () => {
  csrf();
  fetchMock.mockResolvedValueOnce(
    response({
      user: {
        id: '000000000000000000000001',
        email: 'a@example.com',
        name: 'A',
        role: null,
      },
    }),
  );
  await expect(login('a@example.com', 'password')).resolves.toMatchObject({
    role: null,
  });
  csrf();
  fetchMock.mockResolvedValueOnce(response({ detail: 'Signed out.' }));
  await logout();
  expect(fetchMock.mock.calls[3][0]).toContain('/auth/logout/');
  expect(fetchMock.mock.calls[3][1]).toMatchObject({
    method: 'POST',
    credentials: 'include',
    headers: { 'X-CSRFToken': 'test-csrf' },
  });
});
