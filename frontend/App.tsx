import { NotificationProvider } from './src/context/NotificationContext';
import {
  ThemeProvider,
  useNavigationTheme,
  useThemePreference,
} from './src/theme/ThemeProvider';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './src/context/AuthContext';

import RootNavigator from './src/navigation/RootNavigator';

import { MapsEnabled } from './src/maps/MapsEnabled';

function ThemedApp() {
  const navigationTheme = useNavigationTheme();
  const { selected } = useThemePreference();
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle={selected === 'dark' ? 'light-content' : 'dark-content'}
      />
      <AuthProvider>
        <NotificationProvider>
          <NavigationContainer theme={navigationTheme}>
            <RootNavigator />
          </NavigationContainer>
        </NotificationProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

export default function App({
  mapsEnabled = false,
}: {
  mapsEnabled?: boolean;
}) {
  return (
    <ThemeProvider>
      <MapsEnabled.Provider value={mapsEnabled}>
        <ThemedApp />
      </MapsEnabled.Provider>
    </ThemeProvider>
  );
}
