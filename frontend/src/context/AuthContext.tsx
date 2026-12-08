import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { getSession, logout } from '../services/authService';
import { ApiError } from '../services/api';
import {
  currentFirebaseUser,
  signOutFirebase,
  subscribeToFirebaseAuth,
} from '../services/firebaseAuthService';
import type { User } from '../types/user';

type AuthState = {
  user: User | null;
  checking: boolean;
  sessionError: string;
  completeSignIn: (user: User, firebaseUid?: string) => void;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
  showLogin: () => void;
  applyProfile: (user: User) => void;
};
const AuthContext = createContext<AuthState | null>(null);
const SESSION_RENEWAL_MS = 60_000;

function isTemporarySessionFailure(error: unknown) {
  if (error instanceof ApiError) {
    return error.status === undefined || error.status >= 500 || error.status === 429;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'auth/network-request-failed' ||
      error.code === 'auth/too-many-requests')
  );
}

function logSessionFailure(error: unknown) {
  if (!__DEV__) return;
  const details =
    typeof error === 'object' && error !== null
      ? (error as Record<string, unknown>)
      : {};
  console.warn('[LeaseGuard auth diagnostic]', {
    stage: 'django-session-restoration',
    errorName: error instanceof Error ? error.name : typeof error,
    errorCode: typeof details.code === 'string' ? details.code : undefined,
    httpStatus: typeof details.status === 'number' ? details.status : undefined,
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const currentUser = useRef<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const pending = useRef<{ controller: AbortController; done: Promise<void> } | null>(null);
  const lastVerifiedAt = useRef<number | null>(null);
  const switchingIdentity = useRef(false);
  const restorePaused = useRef(false);
  const signingOut = useRef(false);
  const authInitialized = useRef(false);
  const firebaseUid = useRef<string | null | undefined>(undefined);
  const authGeneration = useRef(0);
  const logoutPending = useRef(false);
  const logoutInFlight = useRef<Promise<void> | null>(null);
  const pendingLogoutFirebaseUid = useRef<string | null>(null);
  const localSignOut = useRef(false);

  const cancelCheck = useCallback(() => {
    pending.current?.controller.abort();
    pending.current = null;
  }, []);

  const updateUser = useCallback((nextUser: User | null) => {
    currentUser.current = nextUser;
    setUser(nextUser);
  }, []);

  const invalidateBackendSession = useCallback(() => {
    if (logoutInFlight.current) return logoutInFlight.current;
    const generation = authGeneration.current;
    const uid = pendingLogoutFirebaseUid.current;
    const operation = logout(undefined, uid ?? undefined)
      .then(() => {
        if (pendingLogoutFirebaseUid.current === uid) {
          logoutPending.current = false;
          pendingLogoutFirebaseUid.current = null;
        }
        if (generation === authGeneration.current && !currentFirebaseUser()) {
          setSessionError('');
        }
      })
      .catch(() => {
        // The local account stays cleared. Retry the Django logout on resume.
        logoutPending.current = true;
        if (generation === authGeneration.current) {
          setSessionError(
            'LeaseGuard could not confirm sign-out. Reconnect to finish signing out.',
          );
        }
      })
      .finally(() => {
        logoutInFlight.current = null;
      });
    logoutInFlight.current = operation;
    return operation;
  }, []);

  const refreshSession = useCallback(async () => {
    if (
      !authInitialized.current ||
      signingOut.current ||
      localSignOut.current ||
      switchingIdentity.current
    ) return;
    if (logoutPending.current && !currentFirebaseUser()) {
      const generation = authGeneration.current;
      setChecking(true);
      await invalidateBackendSession();
      if (generation === authGeneration.current) setChecking(false);
      return;
    }
    if (restorePaused.current) return;
    // Do not abort an in-flight token exchange: its HTTP response may still
    // rotate the session cookie. Auth changes wait behind it in the service
    // mutation queue, and its generation check prevents stale UI updates.
    if (pending.current) return pending.current.done;
    const controller = new AbortController();
    const generation = authGeneration.current;
    const expectedUid = currentFirebaseUser()?.uid ?? null;
    if (expectedUid !== firebaseUid.current) return;
    const startedAt = Date.now();
    const isCurrent = () =>
      !controller.signal.aborted &&
      generation === authGeneration.current &&
      (currentFirebaseUser()?.uid ?? null) === expectedUid;
    // Keep a verified account interactive and leave any existing recovery
    // message in place until the retry actually verifies the session.
    if (!currentUser.current) setChecking(true);
    const done = (async () => {
      try {
        const sessionUser = await getSession(controller.signal);
        if (!isCurrent()) return;
        if (expectedUid) {
          logoutPending.current = false;
          pendingLogoutFirebaseUid.current = null;
        }
        lastVerifiedAt.current = sessionUser ? startedAt : null;
        updateUser(sessionUser);
        setSessionError('');
      } catch (error) {
        if (!isCurrent()) return;
        lastVerifiedAt.current = null;
        if (error instanceof ApiError && error.code === 'account_link_required') {
          logSessionFailure(error);
          updateUser(null);
          setSessionError('');
        } else if (
          currentUser.current &&
          isTemporarySessionFailure(error)
        ) {
          // Keep the authenticated navigator mounted during temporary backend
          // outages. The overlay blocks protected UI actions while preserving
          // in-progress screen state until Firebase can renew the Django
          // session on retry or app resume.
          setSessionError(
            error instanceof ApiError ? error.message : 'Unable to check your session. Please try again.',
          );
        } else if (expectedUid) {
          updateUser(null);
          setChecking(true);
          // A Firebase identity that Django can no longer verify must not keep
          // the old Django cookie session available to the next screen.
          if (!logoutPending.current) {
            pendingLogoutFirebaseUid.current = expectedUid;
          }
          await invalidateBackendSession();
          if (isCurrent()) {
            setSessionError('Your sign-in could not be verified. Please sign in again.');
          }
        } else {
          updateUser(null);
          setSessionError(
            error instanceof ApiError
              ? error.message
              : 'Unable to check your session. Please try again.',
          );
        }
      } finally {
        if (pending.current?.controller === controller) pending.current = null;
        if (isCurrent()) setChecking(false);
      }
    })();
    pending.current = { controller, done };
    return done;
  }, [invalidateBackendSession, updateUser]);

  useEffect(() => {
    const generationRef = authGeneration;
    const unsubscribe = subscribeToFirebaseAuth(firebaseUser => {
      const nextUid = firebaseUser?.uid ?? null;
      if (localSignOut.current) {
        firebaseUid.current = nextUid;
        updateUser(null);
        setChecking(false);
        return;
      }
      if (!authInitialized.current) {
        authInitialized.current = true;
        firebaseUid.current = nextUid;
        // Restore the selected Firebase identity, or a legacy Django session
        // when there is no Firebase user yet.
        refreshSession().catch(() => undefined);
        return;
      }
      if (firebaseUid.current === nextUid) return;

      const previousUid = firebaseUid.current;
      firebaseUid.current = nextUid;
      const generation = ++authGeneration.current;
      lastVerifiedAt.current = null;
      restorePaused.current = false;
      switchingIdentity.current = Boolean(firebaseUser);
      updateUser(null); // Hide the previous account before any network request.
      setSessionError('');
      setChecking(Boolean(firebaseUser));

      if (signingOut.current) return;
      if (!firebaseUser) {
        setChecking(false);
        if (previousUid) {
          pendingLogoutFirebaseUid.current = previousUid;
          invalidateBackendSession();
        }
        return;
      }

      // Clear a previous Firebase or legacy Django cookie before switching
      // identities. The auth service serializes this with token exchanges.
      (async () => {
        if (previousUid !== undefined) {
          pendingLogoutFirebaseUid.current = previousUid;
          await invalidateBackendSession();
        }
        await pending.current?.done;
        if (
          generation === authGeneration.current &&
          currentFirebaseUser()?.uid === nextUid
        ) {
          switchingIdentity.current = false;
          if (!currentUser.current) await refreshSession();
        }
      })().catch(() => undefined);
    });
    return () => {
      unsubscribe();
      ++generationRef.current;
      authInitialized.current = false;
      switchingIdentity.current = false;
      cancelCheck();
    };
  }, [cancelCheck, invalidateBackendSession, refreshSession, updateUser]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const scheduleRenewal = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (
          AppState.currentState === 'active' &&
          (currentFirebaseUser() || logoutPending.current)
        ) {
          refreshSession().catch(() => undefined);
        }
        scheduleRenewal();
      }, SESSION_RENEWAL_MS);
    };
    scheduleRenewal();
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' || pending.current || switchingIdentity.current) return;
      // A recent Firebase exchange already renewed the session. An overdue
      // foreground check also restarts the timer so it cannot race the tick.
      if (
        currentFirebaseUser() &&
        lastVerifiedAt.current !== null &&
        Date.now() - lastVerifiedAt.current < SESSION_RENEWAL_MS
      ) return;
      refreshSession().catch(() => undefined);
      scheduleRenewal();
    });
    return () => {
      subscription?.remove();
      clearTimeout(timer);
    };
  }, [refreshSession]);

  const completeSignIn = (authenticated: User, expectedUid?: string) => {
    if (signingOut.current || (expectedUid && currentFirebaseUser()?.uid !== expectedUid)) return;
    restorePaused.current = false;
    localSignOut.current = false;
    switchingIdentity.current = false;
    ++authGeneration.current;
    lastVerifiedAt.current = Date.now();
    logoutPending.current = false;
    pendingLogoutFirebaseUid.current = null;
    setSessionError('');
    setChecking(false);
    updateUser(authenticated);
  };
  const showLogin = () => {
    restorePaused.current = true;
    switchingIdentity.current = false;
    ++authGeneration.current;
    updateUser(null);
    setChecking(false);
    if (!logoutPending.current) setSessionError('');
  };
  const signOut = async () => {
    const expectedUid = currentFirebaseUser()?.uid ?? firebaseUid.current ?? null;
    pendingLogoutFirebaseUid.current = expectedUid;
    localSignOut.current = true;
    switchingIdentity.current = false;
    lastVerifiedAt.current = null;
    ++authGeneration.current;
    updateUser(null);
    setChecking(false);
    signingOut.current = true;
    try {
      try {
        // Do not bind this request to the Settings screen's AbortSignal. We
        // clear the local user immediately, which unmounts Settings; aborting
        // its controller there can cancel the Django logout after the server
        // has already processed it and incorrectly show the recovery screen.
        await logout(undefined, expectedUid ?? undefined);
        logoutPending.current = false;
        pendingLogoutFirebaseUid.current = null;
        setSessionError('');
      } catch {
        logoutPending.current = true;
        setSessionError(
          'LeaseGuard could not confirm sign-out. Reconnect to finish signing out.',
        );
      }
      try {
        await signOutFirebase();
        localSignOut.current = false;
      } catch {
        setSessionError('LeaseGuard could not finish signing out. Please retry.');
      }
    } finally {
      signingOut.current = false;
      firebaseUid.current = null;
      updateUser(null);
      setChecking(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        checking,
        sessionError,
        completeSignIn,
        refreshSession,
        signOut,
        showLogin,
        applyProfile: edited => {
          if (currentUser.current?.id === edited.id) updateUser(edited);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
