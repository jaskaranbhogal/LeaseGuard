import { colors as original } from './originalColors';

export type MobileTheme = 'original' | 'website' | 'dark';
export type DesktopTheme = 'original' | 'dark';
type Base = { [K in keyof typeof original]: string };

export type Palette = Base & {
  surface: string;
  input: string;
  heading: string;
  dangerSurface: string;
  navigation: string;
  navigationText: string;
  onPrimary: string;
  overlay: string;
  shadow: string;
  hovered: string;
  pressed: string;
  info: string;
};

export const originalPalette: Palette = {
  ...original,
  surface: original.white,
  input: original.white,
  heading: original.headerNavy,
  dangerSurface: '#FFF5F5',
  navigation: original.white,
  navigationText: original.ink,
  onPrimary: original.white,
  overlay: '#00000066',
  shadow: '#000000',
  hovered: '#104dbb',
  pressed: '#0e45b9',
  info: original.brand,
};
export const websitePalette: Palette = {
  ...originalPalette,
  background: '#FFFFFF',
  primary: '#0D766E',
  brand: '#0D766E',
  actionBlue: '#0D766E',
  progress: '#0D766E',
  text: '#142C3F',
  ink: '#142C3F',
  navy: '#142C3F',
  headerNavy: '#142C3F',
  heading: '#142C3F',
  textSecondary: '#506579',
  muted: '#506579',
  border: '#D3E5DF',
  cardBorder: '#D3E5DF',
  divider: '#D3E5DF',
  navigation: '#0D766E',
  navigationText: '#D5EEEA',
  brandTint: '#D5EEEA',
  brandSoft: '#E8F5F2',
  brandSoftBorder: '#C3E0DA',
  brandSoftText: '#315B56',
  hovered: '#095F58',
  pressed: '#064F49',
  info: '#0D766E',
};
export const darkPalette: Palette = {
  ...originalPalette,
  background: '#101722',
  surface: '#1D2838',
  white: '#1D2838',
  input: '#243244',
  navigation: '#172131',
  navigationText: '#F1F5F9',
  text: '#F1F5F9',
  ink: '#F1F5F9',
  navy: '#F1F5F9',
  textSecondary: '#9CAFC5',
  muted: '#9CAFC5',
  label: '#C4D2E2',
  placeholder: '#9CAFC5',
  headerNavy: '#172131',
  heading: '#F1F5F9',
  dangerSurface: '#482525',
  headerSubtitle: '#9CAFC5',
  readOnly: '#243244',
  cameraBackdrop: '#101722',
  primary: '#5288FF',
  actionBlue: '#83A9FF',
  brand: '#83A9FF',
  progress: '#5288FF',
  onPrimary: '#101722',
  border: '#334155',
  divider: '#334155',
  cardBorder: '#334155',
  brandTint: '#263D66',
  brandSoft: '#23344D',
  brandSoftBorder: '#435F8A',
  brandSoftText: '#BFDAFF',
  error: '#FFB1A9',
  errorTint: '#482525',
  success: '#81D9A9',
  successText: '#81D9A9',
  successTint: '#203A32',
  warnBg: '#483819',
  warnText: '#F9D38A',
  disabledBg: '#344156',
  disabledText: '#BCCADA',
  toast: '#243244',
  overlay: '#000000B0',
  hovered: '#7CA6FF',
  pressed: '#91B4FF',
  info: '#83A9FF',
};
export const desktopDarkPalette: Palette = {
  ...darkPalette,
  background: '#0D1620',
  surface: '#162532',
  white: '#162532',
  input: '#1D2E3C',
  navigation: '#111F2C',
  headerNavy: '#111F2C',
  text: '#EDF3F7',
  ink: '#EDF3F7',
  navy: '#EDF3F7',
  border: '#2C4050',
  cardBorder: '#2C4050',
  divider: '#2C4050',
  primary: '#269E91',
  brand: '#65CFC2',
  actionBlue: '#65CFC2',
  progress: '#269E91',
  brandTint: '#193B3E',
  brandSoft: '#19383B',
  brandSoftBorder: '#315654',
  brandSoftText: '#A5DCD6',
  hovered: '#49B5A8',
  pressed: '#65CFC2',
  info: '#65CFC2',
};
export const mobilePalettes = {
  original: originalPalette,
  website: websitePalette,
  dark: darkPalette,
};
