import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from './Icon';
import { themedStyles } from '../theme/ThemeProvider';

export default function SelectionMenu<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; inset?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const styles = useStyles();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        accessibilityHint={
          options.find(option => option.value === value)?.label
        }
        style={styles.row}
        onPress={() => setOpen(current => !current)}
      >
        <Text style={styles.label}>{label}</Text>
        <Text numberOfLines={1} style={styles.value}>
          {options.find(option => option.value === value)?.label}
        </Text>
        <View style={open ? styles.expanded : undefined}>
          <Icon name="chevron" size={16} />
        </View>
      </Pressable>
      {open && (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={label}
          style={styles.menu}
        >
          {options.map(option => (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: value === option.value }}
              aria-checked={value === option.value}
              style={[
                styles.option,
                option.inset && styles.inset,
                value === option.value && styles.selected,
              ]}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              <Text style={styles.label}>{option.label}</Text>
              {value === option.value && <Icon name="check" size={16} />}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    row: {
      minHeight: 52,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      paddingHorizontal: 14,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    label: { flex: 1, color: colors.ink, fontSize: 15 },
    value: { maxWidth: '48%', color: colors.muted, fontSize: 13 },
    expanded: { transform: [{ rotate: '90deg' }] },
    menu: {
      marginTop: 4,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    option: {
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },
    inset: { paddingLeft: 30 },
    selected: { backgroundColor: colors.brandSoft },
  }),
);
