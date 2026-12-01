import {
  NavigationContainer,
  type LinkingOptions,
  type ParamListBase,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import LoadingView from './src/components/LoadingView';
import RootNavigator from './src/navigation/RootNavigator';
import InvitationAcceptance from './web/InvitationAcceptance';
const acceptingInvitation = window.location.pathname === '/invite/accept';
const tenant = {
  TenantTabs: {
    path: 'tenant',
    initialRouteName: 'Home',
    screens: { Home: '', Inspections: 'inspections', Settings: 'settings' },
  },
  GuidedInspection: 'tenant/inspection/:inspectionId',
  TenantBaseline: 'tenant/baseline/:unitId',
  ReportMaintenance: 'tenant/maintenance/new',
  MaintenanceDetail: 'tenant/maintenance/:requestId',
  History: 'tenant/history',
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
  const { user, checking } = useAuth();
  if (checking && !user) return <LoadingView />;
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
  return (
    <NavigationContainer
      linking={linking}
      documentTitle={{
        formatter: options =>
          options?.title ? `${options.title} · LeaseGuard` : 'LeaseGuard',
      }}
    >
      <RootNavigator />
    </NavigationContainer>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        {acceptingInvitation ? <InvitationAcceptance /> : <BrowserNavigation />}
      </AuthProvider>
    </SafeAreaProvider>
  );
}
