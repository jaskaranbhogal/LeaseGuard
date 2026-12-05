import { themedStyles } from '../../theme/ThemeProvider';
import { useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Button from '../../components/Button';
import Input from '../../components/Input';
import type { AuthStackParamList } from '../../navigation/types';
import { ApiError } from '../../services/api';
import { firebaseErrorMessage, sendPasswordReset } from '../../services/firebaseAuthService';
import { requestPasswordReset } from '../../services/authService';
import { typography } from '../../theme/typography';
import { emailError } from '../../utils/validation';
import { useAuthRequest } from '../../utils/useAuthRequest';

type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;
export default function ForgotPasswordScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [submitted, setSubmitted] = useState(false);
  const request = useAuthRequest();
  function submit() {
    setSubmitted(true);
    if (emailError(email)) {
      return;
    }
    Keyboard.dismiss();
    const address = email.trim();
    request.run(
      async signal => {
        if (route.params?.legacy) return requestPasswordReset(address, signal);
        try {
          await sendPasswordReset(address);
          return 'email' as const;
        } catch (error) {
          throw new ApiError(firebaseErrorMessage(error));
        }
      },
      delivery =>
        navigation.replace('ResetEmailSent', { email: address, delivery }),
    );
  }
  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
        >
          <View testID={Platform.OS === 'web' ? 'web-account-reset-heading' : undefined} style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>
              Reset password
            </Text>
            <Text style={styles.subtitle}>
              We’ll email you a secure password-reset link.
            </Text>
          </View>
          <View style={styles.body}>
            <Input
              label="Email address"
              placeholder="Enter your email"
              value={email}
              onChangeText={value => {
                setEmail(value);
                request.clearError();
              }}
              error={submitted ? emailError(email) : undefined}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              editable={!request.loading}
              returnKeyType="send"
              onSubmitEditing={submit}
            />
            {request.error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {request.error}
              </Text>
            ) : null}
            <Button
              title="Send reset email"
              variant="reset"
              loading={request.loading}
              onPress={submit}
            />
            <Button
              title="Back to sign in"
              variant="outline"
              disabled={request.loading}
              onPress={() =>
                navigation.reset({ index: 0, routes: [{ name: 'Login' }] })
              }
            />
            <Text style={styles.note}>
              For your privacy, we won’t confirm whether an account exists for
              this email address.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.headerNavy },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, backgroundColor: colors.background },
  header: {
    backgroundColor: colors.headerNavy,
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 24,
    gap: 6,
  },
  title: {
    color: colors.white,
    fontSize: 26,
    fontWeight: typography.bold,
    letterSpacing: -0.3,
  },
  subtitle: { color: colors.headerSubtitle, fontSize: 14, lineHeight: 20 },
  body: { paddingHorizontal: 20, paddingTop: 24, gap: 12 },
  error: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.errorTint,
    color: colors.error,
    fontSize: 14,
    lineHeight: 20,
  },
  note: {
    marginTop: 12,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
}));
