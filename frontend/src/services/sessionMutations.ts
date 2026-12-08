import type { User } from '../types/user';
import { ApiError } from './api';
import { currentFirebaseUser } from './firebaseAuthService';

// Native session mutations share a cookie jar. Preserve their order and only
// join matching Firebase exchanges when there is no intervening mutation.
let queue = Promise.resolve();
let exchange: { token: string; result: Promise<User> } | undefined;

export function requireActiveFirebaseUser(uid: string) {
  if (currentFirebaseUser()?.uid !== uid) {
    throw new ApiError('The active account changed. Please sign in again.', 401);
  }
}

export function serializeSessionMutation<T>(operation: () => Promise<T>) {
  exchange = undefined;
  const result = queue.then(operation, operation);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

export function exchangeFirebaseSession(token: string, operation: () => Promise<User>) {
  if (exchange?.token === token) return exchange.result;

  const result = serializeSessionMutation(operation);
  exchange = { token, result };
  const release = () => {
    if (exchange?.result === result) exchange = undefined;
  };
  result.then(release, release);
  return result;
}
