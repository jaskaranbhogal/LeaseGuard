import { useLayoutEffect } from 'react';
import { useThemePreference } from './ThemeProvider';

export function ThemeBridge() {
  const { palette, selected, desktop } = useThemePreference();
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = selected;
    root.dataset.themeSurface = desktop ? 'desktop' : 'mobile';
    root.style.backgroundColor = palette.background;
    root.style.colorScheme = selected === 'dark' ? 'dark' : 'light';
    for (const [key, value] of Object.entries(palette))
      root.style.setProperty(`--lg-${key}`, value);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', palette.navigation);
  }, [desktop, palette, selected]);
  return null;
}
