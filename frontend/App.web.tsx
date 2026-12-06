import { NotificationProvider } from './src/context/NotificationContext';
import {
  ThemeProvider,
  useNavigationTheme,
  useThemePreference,
} from './src/theme/ThemeProvider';
import { ThemeBridge } from './src/theme/ThemeBridge';
import { useEffect, useState } from 'react';
import {
  NavigationContainer,
  type LinkingOptions,
  type ParamListBase,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { Button, Feedback } from './web/desktop/ui';
import RootNavigator from './src/navigation/RootNavigator';
import Account, { AccountPrivacy } from './web/desktop/Account';
import InvitationAcceptance from './web/InvitationAcceptance';
import { Documents, Report } from './web/desktop/Records';
import { Link } from './web/desktop/ui';
import Workspace, { useDesktopLocation } from './web/desktop/Workspace';
const acceptingInvitation = window.location.pathname === '/invite/accept';
const tenant = {
  TenantTabs: {
    path: 'tenant',
    initialRouteName: 'Home',
    screens: { Home: '', Inspections: 'inspections', History: 'history', Settings: 'settings' },
  },
  GuidedInspection: 'tenant/inspection/:inspectionId',
  TenantBaseline: 'tenant/baseline/:unitId',
  ReportMaintenance: 'tenant/maintenance/new',
  MaintenanceDetail: 'tenant/maintenance/:requestId',
  Notifications: 'tenant/notifications',
  Profile: 'tenant/profile',
  PrivacySecurity: 'tenant/security',
  PrivacyPolicy: 'tenant/privacy',
  Appointments: 'tenant/appointments',
  InspectionSubmitted: 'tenant/submitted/:inspectionId',
  ReviewInspectionPhoto: 'tenant/photo/:stepIndex',
  InspectionAvailability: 'tenant/availability',
};
const landlord = {
  HomeStack: {
    path: 'landlord',
    initialRouteName: 'Dashboard',
    screens: {
      Dashboard: '',
      Properties: 'properties',
      InspectionCenter: 'inspection-center',
      EditProperty: 'properties/:propertyId/edit',
      FindProfessionals: 'maintenance/:requestId/professionals',
      AddProperty: 'property/new',
      EditUnit: 'property/:propertyId/unit/:unitId',
      MoveInBaseline: 'baseline/:unitId',
      MoveInTour: 'tour/:propertyId/:unitId',
      ScheduleInspection: 'schedule',
      AIInspectionReview: 'inspection/:inspectionId',
      MaintenanceRequests: 'maintenance',
      SavedMaintenanceDetail: 'maintenance/:requestId',
      Notifications: 'notifications',
      Appointments: 'appointments',
    },
  },
  History: 'landlord/history',
  Settings: {
    path: 'landlord/settings',
    initialRouteName: 'SettingsHome',
    screens: {
      SettingsHome: '',
      Profile: 'profile',
      PrivacySecurity: 'security',
      PrivacyPolicy: 'privacy',
    },
  },
};
function BrowserNavigation() {
  const navigationTheme = useNavigationTheme();
  const { user, checking, sessionError, refreshSession, showLogin, signOut } =
    useAuth();
  const path = useDesktopLocation();
  const { desktop: wide } = useThemePreference();
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (!checking || user) setInitialized(true);
  }, [checking, user]);

  // Resolve the initial session before routing, then keep active forms mounted
  // when Firebase checks an identity after a user action.
  if (!initialized && checking && !user) {
    return (
      <Account path={path} onboarding>
        <div className="dw-session-card" role="status">
          <h1>Checking your session</h1>
          <p>Please wait while we reconnect to LeaseGuard.</p>
        </div>
      </Account>
    );
  }
  const screens =
    user?.role === 'tenant'
      ? tenant
      : user?.role === 'landlord'
      ? landlord
      : user
      ? {}
      : {
          Login: '',
          Register: 'register',
          ForgotPassword: 'reset',
          ResetEmailSent: 'reset/sent',
          InviteEmail: 'invite',
        };
  const linking: LinkingOptions<ParamListBase> = {
    prefixes: [window.location.origin],
    config: {
      screens,
      initialRouteName:
        user?.role === 'tenant'
          ? 'TenantTabs'
          : user?.role === 'landlord'
          ? 'HomeStack'
          : user
          ? undefined
          : 'Login',
    },
  };
  const navigator = (
    <NavigationContainer
      theme={navigationTheme}
      onStateChange={() =>
        window.dispatchEvent(new Event('leaseguard:navigation'))
      }
      linking={linking}
      documentTitle={{
        formatter: options =>
          options?.title ? `${options.title} · LeaseGuard` : 'LeaseGuard',
      }}
    >
      <RootNavigator />
    </NavigationContainer>
  );
  const role = user?.role;
  const compact =
    new URLSearchParams(window.location.search).get('compact') === '1';
  const compactDocuments =
    !wide &&
    role &&
    (path === `/${role}/documents` ||
      new RegExp(`^/${role}/documents/report/[a-f0-9]{32}$`).test(path));
  if (
    user &&
    ((wide && !compact) || compactDocuments) &&
    (role === 'landlord' || role === 'tenant')
  ) {
    const suspended = checking || Boolean(sessionError);
    return (
      <div className="dw-auth-guard" key={user.id}>
        <div inert={suspended} aria-hidden={suspended || undefined}>
          {compactDocuments ? (
            <main className="dw-workspace dw-compact-documents">
              <Link button href={`/${role}/history${compact ? '?compact=1' : ''}`}>
                Back to history
              </Link>
              {path.includes('/documents/report/') ? (
                <Report role={role} id={path.split('/').slice(-1)[0]} />
              ) : (
                <Documents role={role} />
              )}
            </main>
          ) : (
            <Workspace role={role} path={path} fallback={navigator} />
          )}
        </div>
        {suspended && (
          <div
            className="dw-session-overlay"
            role="region"
            aria-label="Session status"
          >
            {checking ? (
              <div className="dw-session-card" role="status">
                <h1>Checking your session</h1>
                <p>Please wait while we reconnect to LeaseGuard.</p>
              </div>
            ) : (
              <>
                <Feedback error={sessionError} />
                <div className="dw-actions">
                  <Button primary onClick={() => refreshSession()}>
                    Retry session check
                  </Button>
                  <Button onClick={showLogin}>Return to sign in</Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
  if (!role && !compact) {
    return (
      <Account
        path={path}
        onboarding={Boolean(user)}
        onSignOut={user && !sessionError ? signOut : undefined}
      >
        {navigator}
      </Account>
    );
  }
  return navigator;
}
export default function App() {
  return (
    <ThemeProvider>
      <ThemeBridge />
      <SafeAreaProvider>
        <AuthProvider>
          <NotificationProvider>
            {window.location.pathname === '/privacy-policy' ? (
              <Account path="/privacy-policy">
                <AccountPrivacy />
              </Account>
            ) : acceptingInvitation ? (
              <Account path="/invite/accept">
                <InvitationAcceptance />
              </Account>
            ) : (
              <BrowserNavigation />
            )}
          </NotificationProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
