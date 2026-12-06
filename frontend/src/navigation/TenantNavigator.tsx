import DocumentsScreen from '../screens/shared/DocumentsScreen';
import TenantBaselineScreen from '../screens/tenant/TenantBaselineScreen';
import AppointmentsScreen from '../screens/shared/AppointmentsScreen';
import { TenantDemoProvider } from '../context/TenantDemoContext';
import { TenantGate } from '../components/HousingGate';
import UnitHistoryScreen from '../screens/tenant/UnitHistoryScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import PrivacySecurityScreen from '../screens/shared/PrivacySecurityScreen';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';
import TenantTabs from './TenantTabs';

import GuidedInspectionScreen from '../screens/tenant/GuidedInspectionScreen';
import ReportMaintenanceScreen from '../screens/tenant/ReportMaintenanceScreen';
import InspectionAvailabilityScreen from '../screens/tenant/InspectionAvailabilityScreen';
import MaintenanceDetailScreen from '../screens/tenant/MaintenanceDetailScreen';
import ReviewInspectionPhotoScreen from '../screens/tenant/ReviewInspectionPhotoScreen';
import InspectionSubmittedScreen from '../screens/tenant/InspectionSubmittedScreen';

import type { TenantStackParamList } from './types';

const Stack = createNativeStackNavigator<TenantStackParamList>();

export default function TenantNavigator() {
  return (
    <TenantDemoProvider>
      <TenantGate>
        <Stack.Navigator initialRouteName="TenantTabs">
          <Stack.Screen
            name="Documents"
            component={DocumentsScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="TenantBaseline"
            component={TenantBaselineScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Appointments"
            component={AppointmentsScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="TenantTabs"
            component={TenantTabs}
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="History"
            component={UnitHistoryScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Notifications"
            component={NotificationsScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="PrivacySecurity"
            component={PrivacySecurityScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="PrivacyPolicy"
            component={PrivacyPolicyScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Profile"
            component={ProfileScreen}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="GuidedInspection"
            component={GuidedInspectionScreen}
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="ReportMaintenance"
            component={ReportMaintenanceScreen}
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="InspectionAvailability"
            component={InspectionAvailabilityScreen}
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="MaintenanceDetail"
            component={MaintenanceDetailScreen}
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="ReviewInspectionPhoto"
            component={ReviewInspectionPhotoScreen}
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="InspectionSubmitted"
            component={InspectionSubmittedScreen}
            options={{ headerShown: false }}
          />
        </Stack.Navigator>
      </TenantGate>
    </TenantDemoProvider>
  );
}
