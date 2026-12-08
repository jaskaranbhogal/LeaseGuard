import InspectionCenterScreen from '../screens/landlord/InspectionCenterScreen';
import DocumentsScreen from '../screens/shared/DocumentsScreen';
import PropertiesScreen, {
  EditProperty,
} from '../screens/landlord/PropertiesScreen';
import { FindProfessionals } from '../screens/landlord/SavedMaintenanceScreens';
import MoveInTourScreen from '../screens/landlord/MoveInTourScreen';
import EditUnitScreen from '../screens/landlord/EditUnitScreen';
import AppointmentsScreen from '../screens/shared/AppointmentsScreen';
import { LandlordDemoProvider } from '../context/LandlordDemoContext';
import { LandlordGate } from '../components/HousingGate';
import {
  SavedMaintenanceList,
  SavedMaintenanceDetail,
} from '../screens/landlord/SavedMaintenanceScreens';
import {
  type BottomTabBarProps,
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import BottomNavigation from '../components/BottomNavigation';
import PrivacySecurityScreen from '../screens/shared/PrivacySecurityScreen';
import SettingsScreen from '../screens/shared/SettingsScreen';
import NotificationsScreen from '../screens/shared/NotificationsScreen';
import MoveInBaselineScreen from '../screens/landlord/MoveInBaselineScreen';
import AddPropertyScreen from '../screens/landlord/AddPropertyScreen';
import AIInspectionReviewScreen from '../screens/landlord/AIInspectionReviewScreen';
import ConditionHistoryScreen from '../screens/landlord/ConditionHistoryScreen';
import LandlordDashboardScreen from '../screens/landlord/LandlordDashboardScreen';
import ScheduleInspectionScreen from '../screens/landlord/ScheduleInspectionScreen';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import ProfileScreen from '../screens/shared/ProfileScreen';

import type {
  LandlordSettingsStackParamList,
  LandlordStackParamList,
  LandlordTabParamList,
} from './types';

const Tab = createBottomTabNavigator<LandlordTabParamList>();
const Stack = createNativeStackNavigator<LandlordStackParamList>();
const SettingsStack =
  createNativeStackNavigator<LandlordSettingsStackParamList>();
function HomeStack() {
  return (
    <Stack.Navigator
      initialRouteName="Dashboard"
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen
        name="Documents"
        component={DocumentsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen name="MoveInBaseline" component={MoveInBaselineScreen} />
      <Stack.Screen name="Dashboard" component={LandlordDashboardScreen} />
      <Stack.Screen
        name="MaintenanceRequests"
        component={SavedMaintenanceList}
      />
      <Stack.Screen
        name="SavedMaintenanceDetail"
        component={SavedMaintenanceDetail}
      />
      <Stack.Screen name="InspectionCenter" component={InspectionCenterScreen} />
      <Stack.Screen name="Properties" component={PropertiesScreen} />
      <Stack.Screen name="EditProperty" component={EditProperty} />
      <Stack.Screen name="FindProfessionals" component={FindProfessionals} />
      <Stack.Screen name="MoveInTour" component={MoveInTourScreen} />
      <Stack.Screen name="EditUnit" component={EditUnitScreen} />
      <Stack.Screen name="Appointments" component={AppointmentsScreen} />
      <Stack.Screen name="AddProperty" component={AddPropertyScreen} />
      <Stack.Screen
        name="ScheduleInspection"
        component={ScheduleInspectionScreen}
      />
      <Stack.Screen
        name="AIInspectionReview"
        component={AIInspectionReviewScreen}
      />
    </Stack.Navigator>
  );
}
function SettingsStackScreen() {
  return (
    <SettingsStack.Navigator
      initialRouteName="SettingsHome"
      screenOptions={{
        headerShown: false,
      }}
    >
      <SettingsStack.Screen name="SettingsHome">
        {({ navigation }) => (
          <SettingsScreen
            onPrivacySecurity={() => navigation.navigate('PrivacySecurity')}
            onProfile={() => navigation.navigate('Profile')}
          />
        )}
      </SettingsStack.Screen>

      <SettingsStack.Screen
        name="PrivacySecurity"
        component={PrivacySecurityScreen}
      />

      <SettingsStack.Screen
        name="PrivacyPolicy"
        component={PrivacyPolicyScreen}
      />

      <SettingsStack.Screen name="Profile" component={ProfileScreen} />
    </SettingsStack.Navigator>
  );
}
function LandlordTabBar(props: BottomTabBarProps) {
  return <BottomNavigation {...props} role="landlord" />;
}

const homeOptions = { title: 'Home' };
const historyOptions = { title: 'History' };
const settingsOptions = { title: 'Settings' };

export default function LandlordNavigator() {
  return (
    <LandlordDemoProvider>
      <LandlordGate>
        <Tab.Navigator
          initialRouteName="HomeStack"
          tabBar={LandlordTabBar}
          screenOptions={{ headerShown: false }}
        >
          <Tab.Screen
            name="HomeStack"
            component={HomeStack}
            options={homeOptions}
          />
          <Tab.Screen
            name="History"
            component={ConditionHistoryScreen}
            options={historyOptions}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsStackScreen}
            options={settingsOptions}
          />
        </Tab.Navigator>
      </LandlordGate>
    </LandlordDemoProvider>
  );
}
