import ThemeChoices from '../../components/ThemeChoices';
import { themedStyles, useColors, useThemePreference } from '../../theme/ThemeProvider';
import Button from '../../components/Button';
import Header from '../../components/Header';
import ScreenContainer from '../../components/ScreenContainer';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  Switch,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useAuthRequest } from '../../utils/useAuthRequest';
// Colors that are not in colors.ts yet (same values as before).
const SWITCH_OFF = '#D1D5DB';
const LOGOUT_BORDER = '#F04444';
const SUPPORT_EMAIL = 'leaseguard.testing@gmail.com';

const HELP_TOPICS = [
  {
    question: 'Why do my notification settings reset?',
    answer:
      'Notification preferences are a preview for now, so they reset when you leave Settings.',
  },
  {
    question: 'Where can I see my account details?',
    answer: 'Tap Profile under Account to see your name, email, and role.',
  },
  {
    question: 'How is my data used?',
    answer:
      'Open Privacy & Security, then Privacy Policy, to read how LeaseGuard handles your data.',
  },
];

type SettingsScreenProps = {
  onPrivacySecurity?: () => void;
  onProfile?: () => void;
};
export default function SettingsScreen({
  onPrivacySecurity,
  onProfile,
}: SettingsScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const { selected } = useThemePreference();
  const webThumb = Platform.OS === 'web' && selected !== 'original' ? { activeThumbColor: '#FFFFFF' } : {};
  const { signOut } = useAuth();
  const request = useAuthRequest();

  const [inspectionReminders, setInspectionReminders] = useState(true);
  const [maintenanceUpdates, setMaintenanceUpdates] = useState(true);
  const [severityAlerts, setSeverityAlerts] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <ScreenContainer style={styles.content}>
      <Header
        title="Settings"
        titleStyle={styles.title}
        style={styles.header}
      />

      <Text style={styles.sectionTitle}>ACCOUNT</Text>

      <TouchableOpacity
        style={styles.menuItem}
        onPress={onProfile}
        accessibilityRole="button"
        accessibilityLabel="Profile"
      >
        <Text style={styles.menuText}>Profile</Text>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      <Text style={[styles.sectionTitle, styles.notificationSection]}>
        NOTIFICATIONS
      </Text>

      <View style={styles.menuItem}>
        <Text style={styles.menuText}>Inspection Reminders</Text>

        <Switch
          accessibilityLabel="Inspection Reminders"
          value={inspectionReminders}
          onValueChange={setInspectionReminders}
          trackColor={{
            false: SWITCH_OFF,
            true: colors.primary,
          }}
          {...webThumb}
          thumbColor="#FFFFFF"
          ios_backgroundColor={SWITCH_OFF}
        />
      </View>

      <View style={styles.menuItem}>
        <Text style={styles.menuText}>Maintenance Updates</Text>

        <Switch
          accessibilityLabel="Maintenance Updates"
          value={maintenanceUpdates}
          onValueChange={setMaintenanceUpdates}
          trackColor={{
            false: SWITCH_OFF,
            true: colors.primary,
          }}
          {...webThumb}
          thumbColor="#FFFFFF"
          ios_backgroundColor={SWITCH_OFF}
        />
      </View>

      <View style={styles.menuItem}>
        <Text style={styles.menuText}>AI / Severity Alerts</Text>

        <Switch
          accessibilityLabel="AI / Severity Alerts"
          value={severityAlerts}
          onValueChange={setSeverityAlerts}
          trackColor={{
            false: SWITCH_OFF,
            true: colors.primary,
          }}
          {...webThumb}
          thumbColor="#FFFFFF"
          ios_backgroundColor={SWITCH_OFF}
        />
      </View>

      <Text style={styles.notice}>
        Notification preferences are a preview and are not saved. They reset
        when you leave this screen or restart the app. Email and push delivery
        are not enabled.
      </Text>
      <Text style={[styles.sectionTitle, styles.supportSection]}>APPEARANCE</Text>
      <ThemeChoices />

      <Text style={[styles.sectionTitle, styles.supportSection]}>SUPPORT</Text>

      <TouchableOpacity
        style={[styles.menuItem, helpOpen && styles.menuItemOpen]}
        onPress={() => setHelpOpen(open => !open)}
        accessibilityRole="button"
        accessibilityLabel="Help & Support"
        accessibilityState={{ expanded: helpOpen }}
      >
        <Text style={styles.menuText}>Help & Support</Text>
        <Text style={[styles.chevron, helpOpen && styles.chevronOpen]}>›</Text>
      </TouchableOpacity>
      {helpOpen ? (
        <View style={styles.helpPanel}>
          {HELP_TOPICS.map(topic => (
            <View key={topic.question} style={styles.helpTopic}>
              <Text style={styles.helpQuestion}>{topic.question}</Text>
              <Text style={styles.helpAnswer}>{topic.answer}</Text>
            </View>
          ))}
          <Text style={styles.helpQuestion}>Still need help?</Text>
          <TouchableOpacity
            onPress={() =>
              Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})
            }
            accessibilityRole="link"
            accessibilityLabel={`Email support at ${SUPPORT_EMAIL}`}
          >
            <Text style={styles.helpEmail}>{SUPPORT_EMAIL}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <TouchableOpacity
        style={styles.menuItem}
        onPress={onPrivacySecurity}
        accessibilityRole="button"
        accessibilityLabel="Privacy & Security"
      >
        <Text style={styles.menuText}>Privacy & Security</Text>
        <Text style={styles.chevron}>›</Text>
      </TouchableOpacity>

      {request.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {request.error}
        </Text>
      ) : null}
      <Button
        title="Log out"
        loading={request.loading}
        variant="outline"
        onPress={() => request.run(() => signOut(), () => {})}
        style={styles.logoutButton}
      />
    </ScreenContainer>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  content: {
    gap: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },

  // 24px like Login, Register, Inspections, and Profile (Header defaults to 26).
  title: { fontSize: 24 },

  header: { marginBottom: spacing.md },

  // Sizes below match the shared screens (Notifications, dashboards).
  notice: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginBottom: spacing.md,
  },

  sectionTitle: {
    fontSize: 12,
    fontWeight: typography.semibold,
    letterSpacing: 0.6,
    color: colors.muted,
    marginBottom: 10,
  },

  notificationSection: { marginTop: spacing.md },
  supportSection: { marginTop: spacing.md },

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

  menuItemOpen: { marginBottom: spacing.sm },

  helpPanel: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 16,
    marginBottom: 10,
    padding: 14,
    gap: spacing.sm,
  },

  helpTopic: { gap: spacing.xs, marginBottom: spacing.xs },

  helpQuestion: {
    fontSize: 14,
    fontWeight: typography.semibold,
    color: colors.ink,
  },

  helpAnswer: { fontSize: 14, lineHeight: 20, color: colors.muted },

  helpEmail: {
    fontSize: 14,
    fontWeight: typography.semibold,
    color: colors.brand,
  },

  chevron: {
    fontSize: 26,
    fontWeight: '300',
    color: colors.placeholder,
    lineHeight: 28,
  },

  chevronOpen: { transform: [{ rotate: '90deg' }] },

  logoutButton: {
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: LOGOUT_BORDER,
    backgroundColor: colors.dangerSurface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },

  error: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: typography.semibold,
    color: colors.error,
  },
}));
