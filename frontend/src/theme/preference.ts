import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MobileTheme } from './palettes';

const key = 'leaseguard.mobileTheme';
export function loadNativeTheme() {
  return AsyncStorage.getItem(key);
}
export function saveNativeTheme(theme: MobileTheme) {
  return AsyncStorage.setItem(key, theme);
}
