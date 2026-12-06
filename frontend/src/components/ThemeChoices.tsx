import SelectionMenu from './SelectionMenu';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { themedStyles, useThemePreference } from '../theme/ThemeProvider';
import {
  desktopDarkPalette,
  mobilePalettes,
  websitePalette,
  type MobileTheme,
} from '../theme/palettes';

export default function ThemeChoices() {
  const { selected, desktop, select } = useThemePreference();
  const styles = useStyles();
  const options: MobileTheme[] = desktop
    ? ['original', 'dark']
    : ['original', 'website', 'dark'];
  if (!desktop) return (
    <SelectionMenu label="Change theme" value={selected} onChange={select}
      options={options.map(theme => ({ value: theme, label: theme[0].toUpperCase() + theme.slice(1) }))} />
  );
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" aria-level={3} style={styles.heading}>
        Appearance
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Color theme"
        style={styles.options}
      >
        {options.map(theme => {
          const palette = desktop
            ? theme === 'dark'
              ? desktopDarkPalette
              : websitePalette
            : mobilePalettes[theme];
          return (
            <Pressable
              key={theme}
              accessibilityRole="radio"
              aria-checked={selected === theme}
              accessibilityState={{ checked: selected === theme }}
              accessibilityLabel={theme[0].toUpperCase() + theme.slice(1)}
              onPress={() => select(theme)}
              style={[styles.option, selected === theme && styles.selected]}
            >
              <View style={styles.swatches} accessible={false}>
                {[palette.navigation, palette.surface, palette.primary].map(
                  (color, index) => (
                    <View
                      key={index}
                      style={[styles.swatch, { backgroundColor: color }]}
                    />
                  ),
                )}
              </View>
              <Text style={styles.label}>
                {theme[0].toUpperCase() + theme.slice(1)}
              </Text>
              {selected === theme && (
                <Text style={styles.status}>Selected</Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    section: { gap: 8, marginVertical: 16 },
    heading: { color: colors.ink, fontWeight: '600', fontSize: 16 },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    option: {
      minWidth: 91,
      padding: 10,
      gap: 5,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      backgroundColor: colors.surface,
    },
    selected: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
    swatches: { flexDirection: 'row', gap: 4 },
    swatch: {
      width: 16,
      height: 16,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 3,
    },
    label: { color: colors.ink, fontWeight: '600' },
    status: { color: colors.muted, fontSize: 12 },
  }),
);
