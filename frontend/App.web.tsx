import { NotificationProvider } from './src/context/NotificationContext';
import {
  ThemeProvider,
  useNavigationTheme,
  useThemePreference,
} from './src/theme/ThemeProvider';
import { ThemeBridge } from './src/theme/ThemeBridge';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  NavigationContainer,
  getPathFromState,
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
import Workspace from './web/desktop/Workspace';
import {
  notifyBrowserNavigation,
  useBrowserLocation,
} from './src/navigation/browserLocation.web';

function syncNavigatorLocation() {
  // React Navigation writes its history entry in its state listener.
  queueMicrotask(notifyBrowserNavigation);
}

function SessionOverlay({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      className="dw-session-overlay"
      aria-label="Session status"
      ref={ref}
      onCancel={event => event.preventDefault()}
    >
      {children}
    </dialog>
  );
}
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
  const { path, search, entry } = useBrowserLocation();
  const { desktop: wide } = useThemePreference();
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (!checking || user) setInitialized(true);
  }, [checking, user]);

  if (path === '/privacy-policy') {
    return <Account path={path}><AccountPrivacy /></Account>;
  }
  if (path === '/invite/accept') {
    return <Account path={path}><InvitationAcceptance /></Account>;
  }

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
  const compact = new URLSearchParams(search).get('compact') === '1';
  const linking: LinkingOptions<ParamListBase> = {
    prefixes: [window.location.origin],
    getPathFromState: (state, config) => {
      const nextPath = getPathFromState(state, config);
      const url = new URL(nextPath, window.location.origin);
      const reset = url.pathname === '/reset' || url.pathname === '/reset/sent';
      if (!reset && !compact) return nextPath;
      if (reset) {
        url.searchParams.delete('email');
        if (url.searchParams.get('delivery') === 'email') {
          url.searchParams.delete('delivery');
        }
      }
      if (compact) url.searchParams.set('compact', '1');
      return url.pathname + url.search;
    },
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
  const role = user?.role;
  const compactDocuments =
    (!wide || compact) &&
    role &&
    (path === `/${role}/documents` ||
      new RegExp(`^/${role}/documents/report/[a-f0-9]{32}$`).test(path));
  const desktopGuard = ((wide && !compact) || compactDocuments) &&
    (role === 'landlord' || role === 'tenant');
  const navigator = (
    <NavigationContainer
      key={`${user?.id ?? 'signed-out'}:${entry}`}
      theme={navigationTheme}
      onReady={syncNavigatorLocation}
      onStateChange={syncNavigatorLocation}
      linking={linking}
      documentTitle={{
        formatter: options =>
          options?.title ? `${options.title} · LeaseGuard` : 'LeaseGuard',
      }}
    >
      <RootNavigator guardSession={!desktopGuard} />
    </NavigationContainer>
  );
  if (user && desktopGuard) {
    const suspended = checking || Boolean(sessionError);
    return (
      <div className="dw-auth-guard" key={user.id}>
        <div inert={suspended} aria-hidden={suspended || undefined}>
          {compactDocuments ? (
            <main className="dw-workspace dw-compact-documents" key={path + search}>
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
            <Workspace role={role} path={path} search={search} fallback={navigator} />
          )}
        </div>
        {suspended && (
          <SessionOverlay>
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
          </SessionOverlay>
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
            <BrowserNavigation />
          </NotificationProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
