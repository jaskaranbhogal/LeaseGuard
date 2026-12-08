import { themedStyles } from '../src/theme/ThemeProvider';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';
import { webAuth } from './firebase';
import { API_BASE_URL, ApiError, authPost } from '../src/services/api';
import { chooseRole, linkLegacyAccount, synchronizeFirebaseUser } from '../src/services/authService';
import { firebaseErrorMessage, signOutFirebase } from '../src/services/firebaseAuthService';
import { useAuth } from '../src/context/AuthContext';
import ScreenContainer from '../src/components/ScreenContainer';
import FormInput from '../src/components/Field';
import Button from '../src/components/Button';
import { spacing } from '../src/theme/spacing';
import { INTRO, SECTIONS } from '../src/screens/shared/PrivacyPolicyScreen';
import { navigateWeb } from '../src/navigation/browserLocation.web';

// Keep secrets only in memory and scrub before rendering. No localStorage,
// analytics, clipboard, logging or email-address URL parameters.
let initialEmailLink = '';
function invitationToken(link: string, depth = 0): string {
  if (depth > 3) return '';
  try {
    const url = new URL(link);
    if (![window.location.origin, 'https://leaseguard-five.vercel.app', 'https://leaseguard-9141a.firebaseapp.com'].includes(url.origin)) return '';
    const token = url.searchParams.get('invitation');
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) return token;
    const nested = url.searchParams.get('continueUrl') || url.searchParams.get('link');
    return nested ? invitationToken(nested, depth + 1) : '';
  } catch { return ''; }
}
if (window.location.pathname === '/invite/accept') {
  initialEmailLink = window.location.href;
  window.history.replaceState(null, '', '/invite/accept');
}

export default function InvitationAcceptance() {
  const styles = useStyles();
  const { completeSignIn, signOut, checking } = useAuth();
  const [emailLink] = useState(initialEmailLink);
  useEffect(() => {
    initialEmailLink = '';
  }, []);
  const token = invitationToken(emailLink);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [needsLegacyLink, setNeedsLegacyLink] = useState(false);
  const [completedUid, setCompletedUid] = useState('');
  const [verified, setVerified] = useState(false);
  const [showPolicy, setShowPolicy] = useState(false);
  const [readPolicy, setReadPolicy] = useState(false);
  const [switchApproved, setSwitchApproved] = useState(false);
  const existing = webAuth.currentUser;
  const valid = token && isSignInWithEmailLink(webAuth, emailLink);
  async function verify() {
    setBusy(true); setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/auth/invitation/preflight/`, {
        method: 'POST', credentials: 'omit', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, email: email.trim() }),
      });
      const result = await response.json();
      if (!response.ok || result.canComplete !== true) throw new Error(result.detail || 'The invitation could not be checked.');
      // A different active identity requires an explicit switch before consuming.
      if (webAuth.currentUser && webAuth.currentUser.email?.toLowerCase() !== email.trim().toLowerCase() && !switchApproved) {
        throw new Error('Sign out of the current account before continuing.');
      }
      const firebaseUser = completedUid ? webAuth.currentUser : (await signInWithEmailLink(webAuth, email.trim(), emailLink)).user;
      if (!firebaseUser || (completedUid && firebaseUser.uid !== completedUid)) throw new Error('The active account changed. Reopen your invitation email.');
      setCompletedUid(firebaseUser.uid);
      const user = await synchronizeFirebaseUser(await firebaseUser.getIdToken(true), firebaseUser.uid);
      if (user.role === 'landlord') throw new Error('This is a landlord account. It cannot accept a tenant invitation. Sign out and use the invited tenant account.');
      completeSignIn(user, firebaseUser.uid);
      setVerified(true);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'account_link_required') setNeedsLegacyLink(true);
      setError(e instanceof ApiError || (e instanceof Error && !('code' in e)) ? e.message : firebaseErrorMessage(e));
    } finally { setBusy(false); }
  }
  async function linkLegacy() {
    setBusy(true); setError('');
    try {
      const firebaseUser = webAuth.currentUser;
      if (!firebaseUser) throw new Error('Reopen the invitation email.');
      const user = await linkLegacyAccount(await firebaseUser.getIdToken(true), legacyPassword, firebaseUser.uid);
      setLegacyPassword('');
      if (user.role === 'landlord') throw new Error('A landlord account cannot accept a tenant invitation.');
      completeSignIn(user, firebaseUser.uid);
      setNeedsLegacyLink(false); setVerified(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to link the existing account.'); }
    finally {setBusy(false);}
  }
  async function accept() {
    if (!readPolicy) return;
    setBusy(true); setError('');
    try {
      const firebaseUser = webAuth.currentUser;
      if (!firebaseUser) throw new Error('Sign in through a new invitation link.');
      let user = await synchronizeFirebaseUser(await firebaseUser.getIdToken(true), firebaseUser.uid);
      if (user.role === null && user.canChooseRole) user = await chooseRole('tenant');
      if (user.role !== 'tenant') throw new Error('A tenant account is required.');
      await authPost('/housing/consent/', { policy_version: '2026-11-21', accepted: true });
      await authPost('/tenant/invite/accept/', { token });
      completeSignIn(user, firebaseUser.uid);
      navigateWeb('/tenant', true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to accept the invitation.'); }
    finally { setBusy(false); }
  }
  return <div className="dw-invitation">
    <ScreenContainer style={styles.container}>
    <Text accessibilityRole="header" style={styles.title}>Accept your invitation</Text>
    {!valid ? <Text style={styles.text}>Open the complete link from your invitation email. If you refreshed this page, reopen the email link. Expired or used links require a new invitation.</Text> : <>
      <Text style={styles.text}>Confirm the email address that received this invitation. Property details stay private until LeaseGuard accepts it.</Text>
      {existing && !verified && !switchApproved && !completedUid ? <View style={styles.card}>
        <Text style={styles.text}>You are currently signed in as {existing.email}. Continue only if this is the invited tenant account.</Text>
        <Button title="Use current account" onPress={() => {setEmail(existing.email || ''); setSwitchApproved(true);}} />
        <Button title="Sign out and use invited account" onPress={async () => {await signOut(); await signOutFirebase(); setSwitchApproved(true);}} />
      </View> : null}
      {needsLegacyLink ? <>
        <Text style={styles.text}>An existing LeaseGuard profile uses this email. Prove ownership with its previous LeaseGuard password to retain its records and role.</Text>
        <FormInput label="Previous LeaseGuard password" value={legacyPassword} onChangeText={setLegacyPassword} secureTextEntry autoCapitalize="none" />
        <Button title="Link existing LeaseGuard account" onPress={linkLegacy} disabled={busy || !legacyPassword} />
      </> : !verified ? <>
        <FormInput label="Invited email" editable={!completedUid} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <Button title={completedUid ? "Retry account check" : "Verify invitation email"} onPress={verify} disabled={busy || checking || !email.trim() || Boolean(existing && !switchApproved && !completedUid)} />
      </> : <>
        <Text style={styles.text}>Your email is verified. Accepting links your tenant account to the invited unit. Your existing sign-in methods stay available. If this is your first account, use Forgot password on the sign-in page to set a password before signing in on another device.</Text>
        <Button title={showPolicy ? 'Hide privacy policy' : 'Read privacy policy'} onPress={() => setShowPolicy(!showPolicy)} />
        {showPolicy ? <View style={styles.card}><Text style={styles.text}>{INTRO}</Text>{SECTIONS.map(section => <View key={section.title}><Text style={styles.label}>{section.title}</Text>{[...(section.paragraphs || []), ...(section.bullets || [])].map(p => <Text key={p} style={styles.text}>{p}</Text>)}</View>)}</View> : null}
        <label><input type="checkbox" checked={readPolicy} onChange={event => setReadPolicy(event.currentTarget.checked)} /> I have read the Privacy Policy.</label>
        <Button title="Accept invitation and privacy policy" onPress={accept} disabled={busy || !readPolicy} />
      </>}
    </>}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <Button title="Return to LeaseGuard" onPress={() => navigateWeb('/', true)} disabled={busy} />
    </ScreenContainer>
    <aside className="dw-invitation-help">
      <h2>Your rental</h2>
      <p>Verify the invited email address to connect your LeaseGuard account to your assigned unit.</p>
      <p>Ask your landlord for a new invitation if your link has expired.</p>
    </aside>
  </div>;
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  container: {padding: spacing.lg, gap: spacing.md},
  title: {color: colors.ink, fontSize: 28, fontWeight: '700'},
  label: {color: colors.ink, fontSize: 18, fontWeight: '600'},
  text: {color: colors.muted, fontSize: 16, lineHeight: 24},
  error: {color: colors.error, fontSize: 16},
  card: {padding: spacing.md, gap: spacing.md, borderRadius: 20, backgroundColor: colors.white},
}));
