import {
  createContext,
  useContext,
  useEffect,
  useState,
  type PropsWithChildren,
} from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { DarkTheme, DefaultTheme } from '@react-navigation/native';
import { colors as desktopColors } from './colors';
import {
  desktopDarkPalette,
  mobilePalettes,
  originalPalette,
  type DesktopTheme,
  type MobileTheme,
  type Palette,
} from './palettes';
import { loadNativeTheme, saveNativeTheme } from './preference';
import { createLayout } from './layout';
import { readBrowser, writeBrowser, useDesktopSurface } from './themeBrowser';

export const desktopPalette: Palette = {
  ...originalPalette,
  ...desktopColors,
  surface: '#ffffff',
  input: '#ffffff',
  heading: '#142c3f',
  navigation: '#142c3f',
  navigationText: '#e2edf4',
  onPrimary: '#ffffff',
};

const validMobile = (value: unknown): MobileTheme =>
  value === 'dark' || value === 'website' ? value : 'original';
const validDesktop = (value: unknown): DesktopTheme =>
  value === 'dark' ? 'dark' : 'original';

type ThemeState = {
  palette: Palette;
  selected: MobileTheme;
  desktop: boolean;
  select: (theme: MobileTheme) => void;
};
const ThemeContext = createContext<ThemeState>({
  palette: originalPalette,
  selected: 'original',
  desktop: false,
  select: () => {},
});

export function ThemeProvider({ children }: PropsWithChildren) {
  const { width } = useWindowDimensions();
  const web = Platform.OS === 'web';
  const desktop = useDesktopSurface(width);
  const [ready, setReady] = useState(web);
  const [mobile, setMobile] = useState<MobileTheme>(() =>
    validMobile(readBrowser('mobile')),
  );
  const [large, setLarge] = useState<DesktopTheme>(() =>
    validDesktop(readBrowser('desktop')),
  );
  const selected = desktop ? large : mobile;
  const palette = desktop
    ? large === 'dark'
      ? desktopDarkPalette
      : desktopPalette
    : mobilePalettes[mobile];

  useEffect(() => {
    if (web) return;
    let mounted = true;
    loadNativeTheme()
      .then(value => {
        if (mounted) setMobile(validMobile(value));
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [web]);

  function select(theme: MobileTheme) {
    if (desktop) {
      const value = validDesktop(theme);
      setLarge(value);
      writeBrowser('desktop', value);
    } else {
      setMobile(theme);
      if (web) writeBrowser('mobile', theme);
      else saveNativeTheme(theme).catch(() => {});
    }
  }

  if (!ready) return null;
  return (
    <ThemeContext.Provider value={{ palette, selected, desktop, select }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useThemePreference = () => useContext(ThemeContext);
export const useColors = () => useThemePreference().palette;
export function useNavigationTheme() {
  const { palette, selected } = useThemePreference();
  const theme = selected === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...theme,
    colors: {
      ...theme.colors,
      primary: palette.brand,
      background: palette.background,
      card: palette.navigation,
      text: palette.text,
      border: palette.border,
      notification: palette.error,
    },
  };
}
const layouts = new WeakMap<Palette, ReturnType<typeof createLayout>>();
export function useLayout() {
  const palette = useColors();
  let layout = layouts.get(palette);
  if (!layout) {
    layout = createLayout(palette);
    layouts.set(palette, layout);
  }
  return layout;
}

export function themedStyles<T>(
  create: (colors: Palette, layout: ReturnType<typeof createLayout>) => T,
) {
  const cache = new WeakMap<Palette, T>();
  return function useStyles() {
    const colors = useColors();
    const layout = useLayout();
    if (!cache.has(colors)) cache.set(colors, create(colors, layout));
    return cache.get(colors)!;
  };
}
