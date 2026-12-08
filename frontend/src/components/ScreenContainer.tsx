import { themedStyles, useLayout } from '../theme/ThemeProvider';
import type { PropsWithChildren } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ScreenContainer({
  children,
  style,
  pageScroll = false,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; pageScroll?: boolean }>) {
  const styles = useStyles();
  const layout = useLayout();
  if (Platform.OS === 'web' && pageScroll) {
    return (
      <View testID="web-login-content" style={styles.page}>
        <View testID="web-screen-content" style={[layout.content, styles.content, style]}>
          {children}
        </View>
      </View>
    );
  }
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.scroll}
        >
          <View
            testID={Platform.OS === 'web' ? 'web-screen-content' : undefined}
            style={[layout.content, styles.content, style]}
          >
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  page: { flexGrow: 1, alignItems: 'center', backgroundColor: colors.background },
  content: { flexGrow: 1 },
}));
