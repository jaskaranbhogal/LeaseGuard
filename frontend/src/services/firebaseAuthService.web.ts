import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import { firebaseConfigured, webAuth } from '../../web/firebase';
class AuthFlowError extends Error {}
function configured() {
  if (!firebaseConfigured)
    throw new AuthFlowError(
      'Firebase web configuration is missing. Contact the LeaseGuard team.',
    );
}

function accountEmailEnabled() {
  if (import.meta.env.VITE_LEASEGUARD_REMOTE_PREVIEW === 'true') {
    throw new AuthFlowError('This preview uses assigned test accounts and does not send email.');
  }
}
export class GoogleAccountConflictError extends AuthFlowError {
  constructor(
    public readonly credential: AuthCredential,
    public readonly googleEmail?: string,
  ) {
    super(
      'This Google email already has a LeaseGuard sign-in. Sign in with that account to link Google.',
    );
  }
}
export const currentFirebaseUser = () => webAuth.currentUser;
export const subscribeToFirebaseAuth = (
  callback: (user: User | null) => void,
) => onAuthStateChanged(webAuth, callback);
export async function signInWithEmail(email: string, password: string) {
  configured();
  return (await signInWithEmailAndPassword(webAuth, email.trim(), password))
    .user;
}
export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string,
) {
  accountEmailEnabled();
  configured();
  const { user } = await createUserWithEmailAndPassword(
    webAuth,
    email.trim(),
    password,
  );
  let profileUpdated = true,
    verificationSent = true;
  try {
    await updateProfile(user, {
      displayName: displayName.trim().slice(0, 150),
    });
  } catch {
    profileUpdated = false;
  }
  try {
    await sendEmailVerification(user);
  } catch {
    verificationSent = false;
  }
  return { user, profileUpdated, verificationSent };
}
export async function sendPasswordReset(email: string) {
  accountEmailEnabled();
  configured();
  await sendPasswordResetEmail(webAuth, email.trim());
}
export async function resendVerificationEmail() {
  accountEmailEnabled();
  const user = currentFirebaseUser();
  if (!user || user.emailVerified)
    throw new AuthFlowError(
      'Sign in with the account that needs email verification.',
    );
  await sendEmailVerification(user);
}
export async function refreshEmailVerification() {
  const user = currentFirebaseUser();
  if (!user)
    throw new AuthFlowError('Sign in again to check email verification.');
  await reload(user);
  return currentFirebaseUser()?.emailVerified ? currentFirebaseUser() : null;
}
export async function signInWithGoogle() {
  configured();
  try {
    return (await signInWithPopup(webAuth, new GoogleAuthProvider())).user;
  } catch (error) {
    const e = error as { code?: string; customData?: { email?: string } };
    if (
      e.code === 'auth/popup-closed-by-user' ||
      e.code === 'auth/cancelled-popup-request'
    )
      return null;
    if (e.code === 'auth/account-exists-with-different-credential') {
      const credential = GoogleAuthProvider.credentialFromError(
        error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0],
      );
      if (credential)
        throw new GoogleAccountConflictError(credential, e.customData?.email);
    }
    throw error;
  }
}
export async function linkGoogleToEmailAccount(
  email: string,
  password: string,
  credential: AuthCredential,
  googleEmail?: string,
) {
  const user = await signInWithEmail(email, password);
  if (googleEmail && user.email?.toLowerCase() !== googleEmail.toLowerCase()) {
    await signOut(webAuth);
    throw new AuthFlowError('Sign in with the email address used for Google.');
  }
  return (await linkWithCredential(user, credential)).user;
}
export async function signOutFirebase() {
  await signOut(webAuth);
}
export function firebaseErrorMessage(error: unknown): string {
  if (error instanceof AuthFlowError) return error.message;
  const e = error as { code?: string; status?: number; message?: string };
  if (typeof e?.status === 'number' && e.message) return e.message;
  const messages: Record<string, string> = {
    'auth/expired-action-code': 'This email link expired. Ask the landlord for a new invitation.',
    'auth/invalid-action-code': 'This email link is invalid or already used. Reopen the latest invitation email.',
    'auth/operation-not-allowed': 'Email-link sign-in is not enabled for this project. Contact the LeaseGuard team.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/email-already-in-use':
      'An account already uses this email. Sign in instead.',
    'auth/weak-password':
      'Choose a stronger password with at least six characters.',
    'auth/too-many-requests': 'Too many attempts. Try again later.',
    'auth/network-request-failed': 'Check your connection and try again.',
    'auth/popup-blocked': 'Allow the Google sign-in popup, then try again.',
    'auth/unauthorized-domain':
      'This browser domain is not enabled for Google sign-in yet.',
  };
  return messages[e?.code || ''] || 'Unable to sign in. Please try again.';
}
