import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ThemeProvider, useThemePreference } from '../src/theme/ThemeProvider';

function Probe() {
  const { palette, selected, select } = useThemePreference();
  return <Text accessibilityLabel="Theme" onPress={() => select('website')}>{selected}:{palette.background}</Text>;
}

it('restores the native preference before rendering and immediately applies a new choice', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('dark');
  let app!: ReactTestRenderer;
  await act(async () => { app = create(<ThemeProvider><Probe /></ThemeProvider>); });
  expect(JSON.stringify(app.toJSON())).toContain('#101722');
  await act(async () => app.root.findByProps({ accessibilityLabel: 'Theme' }).props.onPress());
  expect(JSON.stringify(app.toJSON())).toContain('#F5FAF8');
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('leaseguard.mobileTheme', 'website');
  await act(async () => app.unmount());
  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('website');
  await act(async () => { app = create(<ThemeProvider><Probe /></ThemeProvider>); });
  expect(JSON.stringify(app.toJSON())).toContain('#F5FAF8');
  await act(async () => app.unmount());
});
