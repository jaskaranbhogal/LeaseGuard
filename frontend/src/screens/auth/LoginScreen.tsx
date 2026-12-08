import { themedStyles } from '../../theme/ThemeProvider';
import Header from '../../components/Header';
import { useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Link as NavigationLink } from '@react-navigation/native';
import Button from '../../components/Button';
import Input from '../../components/Input';
import ScreenContainer from '../../components/ScreenContainer';
import type { AuthStackParamList } from '../../navigation/types';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { emailError } from '../../utils/validation';
import BrandIcon from '../../components/BrandIcon';
import { useAuth } from '../../context/AuthContext';
import { linkLegacyAccount, synchronizeFirebaseUser } from '../../services/authService';
import { GoogleAccountConflictError, linkGoogleToEmailAccount } from '../../services/firebaseAuthService';
import {
  currentFirebaseUser,
  firebaseErrorMessage,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../../services/firebaseAuthService';
import { ApiError } from '../../services/api';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

function logSignInFailure(
  stage: 'firebase-auth' | 'django-session',
  error: unknown,
) {
  if (!__DEV__) return;
  const details =
    typeof error === 'object' && error !== null
      ? (error as Record<string, unknown>)
      : {};
  console.warn('[LeaseGuard auth diagnostic]', {
    stage,
    errorName: error instanceof Error ? error.name : typeof error,
    firebaseCode: typeof details.code === 'string' ? details.code : undefined,
    httpStatus: typeof details.status === 'number' ? details.status : undefined,
  });
}

export default function LoginScreen({ navigation }: Props) {
  const styles = useStyles();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [linkRequired, setLinkRequired] = useState(false);
  const [googleConflict, setGoogleConflict] = useState<GoogleAccountConflictError | null>(null);
  const [legacyPassword, setLegacyPassword] = useState('');
  const { completeSignIn } = useAuth();
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const invalidEmail = submitted ? emailError(email) : undefined;
  const invalidPassword =
    submitted && !password ? 'Enter your password.' : undefined;

  async function submit() {
    setSubmitted(true);
    if (emailError(email) || !password) {
      return;
    }
    Keyboard.dismiss();
    setLoading(true);
    setError('');
    setNotice('');
    let failureStage: 'firebase-auth' | 'django-session' = 'firebase-auth';
    try {
      const firebaseUser = await signInWithEmail(email, password);
      if (!firebaseUser.emailVerified) {
        await resendVerificationEmail().catch(() => undefined);
        setNotice('Verify your email using the link we sent, then sign in again.');
        return;
      }
      failureStage = 'django-session';
      try {
        const user = await synchronizeFirebaseUser(
          await firebaseUser.getIdToken(),
          firebaseUser.uid,
        );
        completeSignIn(user, firebaseUser.uid);
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === 'account_link_required') {
          logSignInFailure('django-session', failure);
          try {
            const linkedUser = await linkLegacyAccount(
              await firebaseUser.getIdToken(),
              password,
              firebaseUser.uid,
            );
            completeSignIn(linkedUser, firebaseUser.uid);
          } catch (linkFailure) {
            setLinkRequired(true);
            setError(firebaseErrorMessage(linkFailure));
            logSignInFailure('django-session', linkFailure);
          }
        } else {
          throw failure;
        }
      }
    } catch (failure) {
      logSignInFailure(failureStage, failure);
      setError(firebaseErrorMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  async function continueWithGoogle() {
    setLoading(true);
    setError('');
    setNotice('');
    let failureStage: 'firebase-auth' | 'django-session' = 'firebase-auth';
    try {
      const firebaseUser = await signInWithGoogle();
      if (!firebaseUser) return;
      failureStage = 'django-session';
      try {
        const user = await synchronizeFirebaseUser(
          await firebaseUser.getIdToken(),
          firebaseUser.uid,
        );
        completeSignIn(user, firebaseUser.uid);
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === 'account_link_required') {
          logSignInFailure('django-session', failure);
          setLinkRequired(true);
          setError(failure.message);
        } else {
          throw failure;
        }
      }
    } catch (failure) {
      if (failure instanceof GoogleAccountConflictError) {
        setGoogleConflict(failure);
        if (failure.googleEmail) setEmail(failure.googleEmail);
        setError(failure.message);
      } else {
        logSignInFailure(failureStage, failure);
        setError(firebaseErrorMessage(failure));
      }
    } finally {
      setLoading(false);
    }
  }

  async function linkAccount() {
    const firebaseUser = currentFirebaseUser();
    if (!firebaseUser || !legacyPassword) {
      setError('Enter the password for your existing LeaseGuard account.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const user = await linkLegacyAccount(
        await firebaseUser.getIdToken(),
        legacyPassword,
        firebaseUser.uid,
      );
      completeSignIn(user, firebaseUser.uid);
    } catch (failure) {
      setError(firebaseErrorMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  async function linkGoogleAccount() {
    if (!googleConflict || !legacyPassword) {
      setError('Enter the password for the existing Firebase account.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const firebaseUser = await linkGoogleToEmailAccount(
        email,
        legacyPassword,
        googleConflict.credential,
        googleConflict.googleEmail,
      );
      const user = await synchronizeFirebaseUser(
        await firebaseUser.getIdToken(),
        firebaseUser.uid,
      );
      completeSignIn(user, firebaseUser.uid);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'account_link_required') {
        setLinkRequired(true);
        setError(failure.message);
      } else {
        setError(firebaseErrorMessage(failure));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScreenContainer style={styles.container} pageScroll>
      <Text testID={Platform.OS === 'web' ? 'web-account-brand' : undefined} style={styles.brand}>LeaseGuard</Text>
      <Header title={Platform.OS === 'web' ? 'Sign in' : 'Welcome back'} titleStyle={styles.title} />
      <Text style={styles.subtitle}>
        {Platform.OS === 'web' ? 'Welcome back to LeaseGuard.' : 'Sign in to your account'}
      </Text>
      <View style={styles.form}>
        <Input
          label="Email"
          placeholder="Enter your email"
          value={email}
          onChangeText={value => {
            setEmail(value);
          }}
          error={invalidEmail}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          editable
          returnKeyType="next"
          onSubmitEditing={() => passwordInput.current?.focus()}
        />
        <Input
          ref={passwordInput}
          label="Password"
          placeholder="Enter your password"
          value={password}
          onChangeText={value => {
            setPassword(value);
          }}
          error={invalidPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          editable
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {Platform.OS === 'web' ? (
          <NavigationLink<AuthStackParamList>
            screen="ForgotPassword"
            href="/reset"
            params={{ email: email.trim() }}
            style={[styles.forgot, styles.link, styles.webResetLink]}
          >
            Forgot password?
          </NavigationLink>
        ) : (
          <Pressable
            accessibilityRole="link"
            style={styles.forgot}
            onPress={() =>
              navigation.navigate('ForgotPassword', { email: email.trim() })
            }
          >
            <Text style={styles.link}>Forgot password?</Text>
          </Pressable>
        )}
        {Platform.OS !== 'web' && (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Reset a legacy LeaseGuard password"
            disabled={loading}
            onPress={() =>
              navigation.navigate('ForgotPassword', { email: email.trim(), legacy: true })
            }
          >
            <Text style={styles.link}>Reset a legacy LeaseGuard password</Text>
          </Pressable>
        )}
        <Button
          title={Platform.OS === 'web' ? 'Sign in' : 'Login'}
          disabled={loading}
          loading={loading}
          onPress={submit}
          style={styles.login}
        />
        {notice ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            {notice}
          </Text>
        ) : null}
        {Platform.OS === 'web' && (
          <View testID="web-account-divider"><Text>or</Text></View>
        )}
        <Pressable
          testID={Platform.OS === 'web' ? 'web-account-google' : undefined}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          accessibilityState={{
            disabled: loading,
            busy: loading,
          }}
          disabled={loading}
          onPress={continueWithGoogle}
          style={[
            styles.socialButton,
            styles.googleButton,
            loading && styles.disabled,
          ]}
        >
          <BrandIcon />
          <Text style={styles.googleLabel}>Sign in with Google</Text>
        </Pressable>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
        {googleConflict ? (
          <View style={styles.linkAccount}>
            <Text style={styles.notice}>
              This Google email already has a Firebase email account. Sign in to
              that account once to link Google securely.
            </Text>
            <Input
              label="Firebase account password"
              placeholder="Enter your account password"
              value={legacyPassword}
              onChangeText={setLegacyPassword}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              editable
              returnKeyType="go"
              onSubmitEditing={linkGoogleAccount}
            />
            <Button
              title="Link Google account"
              onPress={linkGoogleAccount}
              loading={loading}
              disabled={loading || !legacyPassword}
            />
          </View>
        ) : null}
        {linkRequired ? (
          <View style={styles.linkAccount}>
            <Text style={styles.notice}>
              Confirm your existing LeaseGuard password to safely link this
              verified email to your current account.
            </Text>
            <Input
              label="Previous LeaseGuard password"
              placeholder="Enter your previous password"
              value={legacyPassword}
              onChangeText={setLegacyPassword}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              editable
              returnKeyType="go"
              onSubmitEditing={linkAccount}
            />
            <Button
              title="Link existing account"
              onPress={linkAccount}
              loading={loading}
              disabled={loading || !legacyPassword}
            />
          </View>
        ) : null}
        {Platform.OS !== 'web' && (
          <>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Register"
              disabled={loading}
              style={styles.register}
              onPress={() => navigation.navigate('Register')}
            >
              <Text style={styles.registerText}>
                Don’t have an account?{' '}
                <Text style={styles.strongLink}>Register</Text>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Joining an invited unit?"
              disabled={loading}
              style={styles.register}
              onPress={() => navigation.navigate('InviteEmail')}
            >
              <Text style={styles.registerText}>
                Got an invite? <Text style={styles.strongLink}>Join your unit</Text>
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </ScreenContainer>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  container: { maxWidth: 560, paddingTop: 36, paddingBottom: spacing.xl, gap: 0 },
  brand: {
    marginBottom: 2,
    fontSize: 20,
    fontWeight: typography.bold,
    color: colors.navy,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: typography.bold,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  form: { marginTop: 18, gap: 14 },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: -12,
  },
  link: { color: colors.primary, fontSize: 14, fontWeight: typography.medium },
  webResetLink: { lineHeight: 44 },
  login: { marginTop: 0 },
  socialButton: {
    minHeight: 50,
    borderRadius: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  googleButton: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#DADCE0',
  },
  googleLabel: {
    flex: 1,
    color: '#3C4043',
    fontSize: 15,
    fontWeight: typography.semibold,
    textAlign: 'center',
  },
  register: { alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  strongLink: { color: colors.primary, fontWeight: typography.semibold },
  registerText: { color: colors.label, fontSize: 14, textAlign: 'center' },
  notice: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  error: { color: colors.error, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  disabled: { opacity: 0.65 },
  linkAccount: { gap: spacing.sm },
}));
