import { currentFirebaseUser } from './firebaseAuthService';
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  'https://leaseguard-api-dyrb.onrender.com/api'
).replace(/\/$/, '');
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}
export async function authorizationHeaders(): Promise<Record<string, string>> {
  const target = new URL(API_BASE_URL);
  if (
    target.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(target.hostname)
  )
    throw new ApiError('A secure API is required.');
  const user = currentFirebaseUser();
  return user ? { Authorization: `Bearer ${await user.getIdToken()}` } : {};
}
export async function authorizedFetch(path: string, options: RequestInit = {}) {
  const target = new URL(API_BASE_URL);
  if (
    target.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(target.hostname)
  )
    throw new ApiError('A secure API is required.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort);
  if (options.signal?.aborted) controller.abort();
  const timer = setTimeout(abort, 120000);
  try {
    const headers = new Headers(options.headers);
    headers.delete('X-CSRFToken');
    headers.delete('Origin');
    headers.delete('Authorization');
    headers.set('Accept', 'application/json');
    Object.entries(await authorizationHeaders()).forEach(([key, value]) =>
      headers.set(key, value),
    );
    return await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: 'omit',
      signal: controller.signal,
      headers,
    });
  } catch {
    throw new ApiError(
      controller.signal.aborted
        ? 'The request timed out. Refresh before retrying.'
        : 'Unable to reach LeaseGuard. Check your connection.',
    );
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
  }
}
export async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await authorizedFetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(
      typeof data?.detail === 'string'
        ? data.detail
        : 'Unable to complete your request.',
      response.status,
      data?.code,
    );
  if (!data || typeof data !== 'object')
    throw new ApiError('Unexpected server response.');
  return data as T;
}
export const authPost = <T>(path: string, data: object, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(data), signal });
