import { themedStyles } from '../../theme/ThemeProvider';
import Header from '../../components/Header';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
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
import Button from '../../components/Button';
import Input from '../../components/Input';
import ScreenContainer from '../../components/ScreenContainer';
import type { AuthStackParamList } from '../../navigation/types';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { emailError } from '../../utils/validation';
import { useAuth } from '../../context/AuthContext';
import { linkLegacyAccount, synchronizeFirebaseUser } from '../../services/authService';
import {
  currentFirebaseUser,
  firebaseErrorMessage,
  refreshEmailVerification,
  registerWithEmail,
  resendVerificationEmail,
} from '../../services/firebaseAuthService';
import { useAuthRequest } from '../../utils/useAuthRequest';
import { ApiError } from '../../services/api';

type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;
export default function RegisterScreen({ navigation }: Props) {
  const styles = useStyles();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [working, setLoading] = useState(false);
  const registration = useAuthRequest();
  const loading = working || registration.loading;
  const [error, setError] = useState('');
  const [pendingVerification, setPendingVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [linkRequired, setLinkRequired] = useState(false);
  const [legacyPassword, setLegacyPassword] = useState('');
  const { completeSignIn } = useAuth();
  const emailInput = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmInput = useRef<ComponentRef<typeof TextInput>>(null);
  const invalidName =
    !name.trim() || name.trim().length > 150
      ? 'Enter your full name (up to 150 characters).'
      : undefined;
  const invalidEmail = emailError(email);
  const invalidPassword =
    password.length < 8
      ? 'Use at least 8 characters.'
      : password.length > 4096
      ? 'Use no more than 4096 characters.'
      : undefined;
  const invalidConfirmation = !confirmPassword
    ? 'Confirm your password.'
    : password !== confirmPassword
    ? 'Passwords do not match.'
    : undefined;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  async function submit() {
    setSubmitted(true);
    if (invalidName || invalidEmail || invalidPassword || invalidConfirmation) {
      return;
    }
    Keyboard.dismiss();
    setError('');
    registration.run(async () => {
      try {
        return await registerWithEmail(email, password, name);
      } catch (failure) {
        throw new ApiError(firebaseErrorMessage(failure));
      }
    }, result => {
      setPendingVerification(true);
      setVerificationSent(result.verificationSent);
      setResendCooldown(result.verificationSent ? 30 : 0);
      if (!result.profileUpdated) {
        setError('Your account was created, but we could not save your name. You can update it later.');
      }
    });
  }

  async function resendVerification() {
    setLoading(true);
    setError('');
    try {
      await resendVerificationEmail();
      setVerificationSent(true);
      setResendCooldown(30);
    } catch (failure) {
      setError(firebaseErrorMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  async function checkVerification() {
    setLoading(true);
    setError('');
    try {
      const firebaseUser = await refreshEmailVerification();
      if (!firebaseUser) {
        setError('Your email is not verified yet. Open the link we sent, then try again.');
        return;
      }
      try {
        const user = await synchronizeFirebaseUser(
          await firebaseUser.getIdToken(true),
          firebaseUser.uid,
        );
        completeSignIn(user, firebaseUser.uid);
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === 'account_link_required') {
          setLinkRequired(true);
          setError(failure.message);
        } else {
          throw failure;
        }
      }
    } catch (failure) {
      setError(firebaseErrorMessage(failure));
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
  function signIn() {
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  }

  const verifyingOnWeb = Platform.OS === 'web' && pendingVerification;
  return (
    <ScreenContainer style={styles.container}>
      <Text testID={Platform.OS === 'web' ? 'web-account-brand' : undefined} style={styles.brand}>LeaseGuard</Text>
      <Header title={verifyingOnWeb ? 'Verify your email' : 'Create an account'} titleStyle={styles.title} />
      {!verifyingOnWeb && <Text style={styles.subtitle}>Get started with LeaseGuard</Text>}
      <View style={styles.form}>
        {!verifyingOnWeb && (
          <>
            <Input
              label="Full name"
              placeholder="Enter your full name"
              value={name}
              onChangeText={value => {
                setName(value);
              }}
              error={submitted ? invalidName : undefined}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              editable={!pendingVerification && !loading}
              returnKeyType="next"
              onSubmitEditing={() => emailInput.current?.focus()}
            />
            <Input
              ref={emailInput}
              label="Email"
              placeholder="Enter your email"
              value={email}
              onChangeText={value => {
                setEmail(value);
              }}
              error={submitted ? invalidEmail : undefined}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              editable={!pendingVerification && !loading}
              returnKeyType="next"
              onSubmitEditing={() => passwordInput.current?.focus()}
            />
            <Input
              ref={passwordInput}
              label="Password"
              placeholder="Create a password"
              value={password}
              onChangeText={value => {
                setPassword(value);
              }}
              error={submitted ? invalidPassword : undefined}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!pendingVerification && !loading}
              returnKeyType="next"
              onSubmitEditing={() => confirmInput.current?.focus()}
            />
            <Text style={styles.hint}>
              Use at least 8 characters. Avoid common passwords, only numbers, and
              passwords similar to your name or email.
            </Text>
            <Input
              ref={confirmInput}
              label="Confirm password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChangeText={value => {
                setConfirmPassword(value);
              }}
              error={submitted ? invalidConfirmation : undefined}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              editable={!pendingVerification && !loading}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
          </>
        )}
        {pendingVerification ? (
          <View style={styles.verification}>
            <Text style={styles.notice}>
              {verificationSent
                ? `We sent a verification link to ${email.trim()}. Verify your email, then return here.`
                : `Your account was created, but we could not send the verification email to ${email.trim()}. Try sending it again.`}
            </Text>
            <Button
              title={resendCooldown ? `Resend email in ${resendCooldown}s` : 'Resend verification email'}
              onPress={resendVerification}
              loading={loading && !linkRequired}
              disabled={loading || resendCooldown > 0}
              variant="outline"
            />
            <Button
              title="I verified my email"
              onPress={checkVerification}
              loading={loading && !linkRequired}
              disabled={loading}
            />
          </View>
        ) : (
          <Button title="Create account" disabled={loading} loading={loading} onPress={submit} />
        )}
        {error || registration.error ? (
          <Text accessibilityRole="alert" style={styles.error}>{error || registration.error}</Text>
        ) : null}
        {linkRequired ? (
          <View style={styles.verification}>
            <Input
              label="Previous LeaseGuard password"
              placeholder="Enter your previous password"
              value={legacyPassword}
              onChangeText={setLegacyPassword}
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              editable
            />
            <Button title="Link existing account" onPress={linkAccount} loading={loading} disabled={loading || !legacyPassword} />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Sign in"
          disabled={loading}
          style={styles.signIn}
          onPress={signIn}
        >
          <Text style={styles.linkMuted}>
            Already have an account? <Text style={styles.link}>Sign in</Text>
          </Text>
        </Pressable>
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
  hint: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  notice: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  error: { color: colors.error, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  verification: { gap: spacing.md },
  signIn: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  linkMuted: { color: colors.label, fontSize: 14, textAlign: 'center' },
  link: { color: colors.primary, fontWeight: typography.semibold },
}));
