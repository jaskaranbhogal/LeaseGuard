import { themedStyles } from '../../theme/ThemeProvider';
import {
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import {
  Alert,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import Header from '../../components/Header';
import ScreenContainer from '../../components/ScreenContainer';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export default function PrivacySecurityScreen() {
  const styles = useStyles();
  // Shared by both roles, so use the generic navigation object.
  const navigation = useNavigation<NavigationProp<ParamListBase>>();

  // Landlord: SettingsHome -> PrivacySecurity (SettingsStack)
  // Tenant: TenantTabs (Settings tab) -> PrivacySecurity (TenantStack)
  // Both push this screen, so goBack() returns to the right place.
  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  // 'PrivacyPolicy' is registered in both the landlord settings stack
  // and the tenant stack.
  const openPrivacyPolicy = () => navigation.navigate('PrivacyPolicy');

  const openCameraSettings = () => {
    Alert.alert(
      'Camera permission',
      'You can turn camera access on or off for LeaseGuard in your device settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ],
    );
  };

  return (
    <ScreenContainer style={styles.container}>
      <Header
        title="Privacy & security"
        onBack={handleBack}
        titleStyle={styles.title}
        style={styles.header}
      />

      <View>
        {/* Photo evidence */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Your photo evidence</Text>
          <Text style={styles.infoText}>
            Stored privately for authorized unit tenants and property managers.
            Authorized application services and processors also handle evidence.
          </Text>
        </View>

        {/* Privacy policy */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={openPrivacyPolicy}
          accessibilityRole="button"
          accessibilityLabel="Privacy policy"
        >
          <Text style={styles.menuText}>Privacy policy</Text>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>

        {/* Consent acknowledgments are versioned and stored by the server. */}
        <View style={[styles.menuItem, styles.consentCard]}>
          <Text style={[styles.menuText, styles.consentHeading]}>
            Consent and data handling
          </Text>
          <Text style={styles.infoText}>
            Required acknowledgment is recorded against your account and policy
            version. Guided evidence is preserved for historical review.
          </Text>
        </View>

        {/* Camera permission */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={openCameraSettings}
          accessibilityRole="button"
          accessibilityLabel="Camera permission"
        >
          <Text style={styles.menuText}>Camera permission</Text>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>

        {/* Disclaimer */}
        <Text style={styles.disclaimer}>
          AI comparisons are advisory. Landlords and tenants make the final
          decisions.
        </Text>
      </View>
    </ScreenContainer>
  );
}

// Sizes and spacing mirror SettingsScreen and the shared screens
// (Notifications, dashboards) so the screens feel consistent.
const useStyles = themedStyles((colors) => StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },

  // Compact page heading.
  title: {
    fontSize: 24,
  },

  header: {
    marginBottom: 0,
  },

  infoCard: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },

  infoTitle: {
    fontSize: 15,
    fontWeight: typography.semibold,
    color: colors.ink,
    marginBottom: spacing.xs,
  },

  infoText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  consentCard: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: spacing.xs,
  },
  consentHeading: { flex: 0 },

  menuItem: {
    minHeight: 52,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  menuText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 15,
    fontWeight: typography.medium,
    color: colors.ink,
  },

  chevron: {
    fontSize: 26,
    fontWeight: '300',
    color: colors.placeholder,
    lineHeight: 28,
  },

  disclaimer: {
    marginTop: spacing.sm,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
}));
