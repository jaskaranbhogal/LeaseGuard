import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import CalendarPicker from './CalendarPicker';
import Icon from './Icon';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';

export default function DateField({
  label,
  value,
  onChange,
  minDate,
  hint,
  placeholder = 'YYYY-MM-DD',
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  minDate?: string;
  hint?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.row, (focused || open) && styles.active]}>
        <TextInput
          accessibilityLabel={label}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          autoCorrect={false}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? 'Close calendar' : 'Open calendar'}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(v => !v)}
          hitSlop={8}
          style={styles.iconButton}
        >
          <Icon
            name={open ? 'close' : 'calendar'}
            size={20}
            color={colors.brand}
          />
        </Pressable>
      </View>
      {open && (
        <CalendarPicker
          label={`Choose ${label.toLowerCase()}`}
          value={value}
          minDate={minDate}
          onChange={iso => {
            onChange(iso);
            setOpen(false);
          }}
        />
      )}
      {!!hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  label: { fontSize: 13, fontWeight: typography.medium, color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 14,
    backgroundColor: colors.white,
    paddingLeft: 14,
  },
  active: { borderColor: colors.brand, borderWidth: 1.5 },
  input: { flex: 1, paddingVertical: 12, fontSize: 15, color: colors.ink },
  iconButton: { paddingHorizontal: 14, paddingVertical: 12 },
  hint: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 2 },
});
