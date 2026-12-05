import { themedStyles } from '../theme/ThemeProvider';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { typography } from '../theme/typography';

export type Choice = { key: string; label: string; detail?: string };

export function ChoiceList({
  options,
  selected,
  onSelect,
  disabled = false,
}: {
  options: Choice[];
  selected?: string;
  onSelect: (key: string) => void;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.list}>
      {options.map((option, index) => {
        const on = option.key === selected;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onSelect(option.key)}
            style={({ pressed }) => [
              styles.row,
              index < options.length - 1 && styles.divider,
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.radio, on && styles.radioOn]}>
              {on && <View style={styles.radioDot} />}
            </View>
            <View style={styles.text}>
              <Text style={[styles.label, on && styles.labelOn]}>
                {option.label}
              </Text>
              {!!option.detail && (
                <Text style={styles.detail}>{option.detail}</Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ChoiceChips({
  options,
  selected,
  onSelect,
  disabled = false,
}: {
  options: Choice[];
  selected?: string;
  onSelect: (key: string) => void;
  disabled?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.chips}>
      {options.map(option => {
        const on = option.key === selected;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onSelect(option.key)}
            style={({ pressed }) => [
              styles.chip,
              on && styles.chipOn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 16,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingVertical: 12,
  },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  pressed: { opacity: 0.7 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.brand },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontSize: 15, color: colors.ink },
  labelOn: { fontWeight: typography.semibold },
  detail: { fontSize: 12, lineHeight: 17, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.white,
    justifyContent: 'center',
  },
  chipOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  chipText: { fontSize: 14, color: colors.ink },
  chipTextOn: { fontWeight: typography.semibold, color: colors.brand },
}));
