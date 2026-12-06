import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ThemeChoices from '../src/components/ThemeChoices';
import { ThemeProvider, useThemePreference } from '../src/theme/ThemeProvider';

function SettingsAppearance() {
  const { palette } = useThemePreference();
  return (
    <>
      <ThemeChoices />
      <Text>{`${palette.background}:${palette.navigation}:${palette.brand}`}</Text>
    </>
  );
}

it('opens the native theme choices on demand and restores the selected palette', async () => {
  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('dark');
  let app!: ReactTestRenderer;
  const mount = async () => {
    await act(async () => {
      app = create(
        <ThemeProvider>
          <SettingsAppearance />
        </ThemeProvider>,
      );
    });
  };
  const controls = () => app.root.findAll(node => typeof node.props.onPress === 'function');
  const radios = () =>
    controls().filter(node => node.props.accessibilityRole === 'radio');
  await mount();
  expect(JSON.stringify(app.toJSON())).toContain('#101722');
  expect(radios()).toHaveLength(0);
  const row = controls().find(node => node.props.accessibilityLabel === 'Change theme');
  expect(row).toBeDefined();
  await act(async () => row!.props.onPress());
  expect(radios().map(node => node.props.accessibilityLabel)).toEqual([
    'Original', 'Website', 'Dark',
  ]);
  await act(async () => radios().find(
    node => node.props.accessibilityLabel === 'Website',
  )!.props.onPress());
  expect(radios()).toHaveLength(0);
  expect(JSON.stringify(app.toJSON())).toContain('#FFFFFF:#FFFFFF:#0D766E');
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('leaseguard.mobileTheme', 'website');
  await act(async () => app.unmount());

  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('website');
  await mount();
  expect(JSON.stringify(app.toJSON())).toContain('#FFFFFF:#FFFFFF:#0D766E');
  await act(async () => app.unmount());
});
