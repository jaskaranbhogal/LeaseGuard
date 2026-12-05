import { themedStyles } from '../../theme/ThemeProvider';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Button from '../../components/Button';
import type { AuthStackParamList } from '../../navigation/types';
import { typography } from '../../theme/typography';

type Props = NativeStackScreenProps<AuthStackParamList, 'ResetEmailSent'>;
export default function ResetEmailSentScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const { email, delivery } = route.params ?? {};
  const preview = delivery === 'console';
  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View testID={Platform.OS === 'web' ? 'web-account-reset-heading' : undefined} style={styles.header}>
          <View style={styles.circle} accessible={false}>
            <Text style={styles.envelope}>✉</Text>
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            Check your email
          </Text>
          <Text style={styles.subtitle}>
            {preview
              ? `Reset request accepted for ${email}.`
              : email
              ? `If an account exists, a password-reset link will be sent to ${email}.`
              : 'If an account exists, check your inbox for a password-reset link.'}
          </Text>
        </View>
        <View style={styles.body}>
          <Button
            title="Return to sign in"
            variant="reset"
            onPress={() =>
              navigation.reset({ index: 0, routes: [{ name: 'Login' }] })
            }
          />
          <Text style={styles.note}>
            {preview
              ? 'Email delivery is not configured in this development build. No email was sent. Eligible reset links appear in the backend worker console.'
              : 'The link opens a secure page to choose a new password. It works once and expires after an hour. Check your spam folder too.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.success },
  scroll: { flexGrow: 1, backgroundColor: colors.background },
  header: {
    backgroundColor: colors.success,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 32,
    gap: 10,
  },
  circle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  envelope: { fontSize: 34, color: colors.success },
  title: {
    color: colors.white,
    fontSize: 26,
    fontWeight: typography.bold,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.white,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  body: { paddingHorizontal: 20, paddingTop: 24, gap: 18 },
  note: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
}));
