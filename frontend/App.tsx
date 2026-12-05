import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './src/context/AuthContext';

import RootNavigator from './src/navigation/RootNavigator';

import { MapsEnabled } from './src/maps/MapsEnabled';
function App({ mapsEnabled = false }: { mapsEnabled?: boolean }) {
  return (
    <MapsEnabled.Provider value={mapsEnabled}>
      <SafeAreaProvider>
        <StatusBar barStyle="dark-content" />
        <AuthProvider>
          <NavigationContainer>
            <RootNavigator />
          </NavigationContainer>
        </AuthProvider>
      </SafeAreaProvider>
    </MapsEnabled.Provider>
  );
}

export default App;
