import { themedStyles, useColors } from '../theme/ThemeProvider';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import AccountScreen from '../components/AccountScreen';
import Button from '../components/Button';
import LoadingScreen from '../screens/auth/LoadingScreen';
import AuthNavigator from './AuthNavigator';
import TenantNavigator from './TenantNavigator';
import LandlordNavigator from './LandlordNavigator';
import ChooseYourRoleScreen from '../screens/auth/ChooseYourRoleScreen';

export default function RootNavigator({ guardSession = true }: { guardSession?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const { user, checking, sessionError, refreshSession, showLogin } = useAuth();
  const [splashReady, setSplashReady] = useState(false);
  const finishSplash = useCallback(() => setSplashReady(true), []);
  // On web, keep the active form mounted while Firebase checks a new identity.
  if (!splashReady || (Platform.OS !== 'web' && checking && !user)) {
    return <LoadingScreen onReady={finishSplash} />;
  }
  const suspended = guardSession && (checking || Boolean(sessionError));
  return (
    <View style={styles.container}>
      <View
        style={styles.container}
        pointerEvents={suspended ? 'none' : 'auto'}
        accessibilityElementsHidden={suspended}
        importantForAccessibility={
          suspended ? 'no-hide-descendants' : 'auto'
        }
        {...(Platform.OS === 'web' && { inert: suspended })}
      >
        {user ? (
          user.role === null && user.canChooseRole === true ? (
            <ChooseYourRoleScreen key={user.id} />
          ) : user.role === 'tenant' ? (
            <TenantNavigator key={user.id} />
          ) : user.role === 'landlord' ? (
            <LandlordNavigator key={user.id} />
          ) : (
            <AccountScreen
              title="Account type not assigned"
              message="Your existing account has no tenant or landlord role. Contact the LeaseGuard team to assign the correct account type before using a dashboard."
            />
          )
        ) : (
          <AuthNavigator />
        )}
      </View>
      {suspended ? (
        <ScrollView
          style={styles.overlay}
          contentContainerStyle={styles.overlayContent}
          accessibilityViewIsModal
          keyboardShouldPersistTaps="handled"
        >
          {checking && Platform.OS === 'web' ? (
            <View accessibilityLiveRegion="polite" style={styles.webStatus}>
              <Text accessibilityRole="header" style={styles.webStatusTitle}>
                Checking your session
              </Text>
              <Text style={styles.webStatusText}>Please wait while we reconnect to LeaseGuard.</Text>
            </View>
          ) : checking ? (
            <ActivityIndicator
              accessibilityLabel="Checking your session"
              color={colors.primary}
            />
          ) : (
            <>
              <Text accessibilityRole="alert" style={styles.error}>
                {sessionError}
              </Text>
              <Button
                title="Retry session check"
                onPress={() => {
                  refreshSession();
                }}
              />
              <Button title="Return to sign in" onPress={showLogin} />
            </>
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  container: { flex: 1 },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
  },
  overlayContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    paddingVertical: 32,
    gap: 16,
  },
  error: { color: colors.error, fontSize: 16, lineHeight: 24 },
  webStatus: {
    backgroundColor: colors.white,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 8,
    padding: 18,
    gap: 6,
  },
  webStatusTitle: { color: colors.ink, fontSize: 22, fontWeight: '600' },
  webStatusText: { color: colors.muted, fontSize: 14 },
}));
