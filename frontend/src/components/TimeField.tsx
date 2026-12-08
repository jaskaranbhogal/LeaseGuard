import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { themedStyles } from '../theme/ThemeProvider';
import { typography } from '../theme/typography';

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const pad = (n: number) => String(n).padStart(2, '0');

export function toTwentyFourHour(hour: number, minute: number, pm: boolean) {
  const h = (hour % 12) + (pm ? 12 : 0);
  return `${pad(h)}:${pad(minute)}`;
}

function parse(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return { hour: 9, minute: 0, pm: false };
  const h = Number(match[1]);
  return { hour: h % 12 || 12, minute: Number(match[2]), pm: h >= 12 };
}

export default function TimeField({
  label = 'Time',
  value,
  onChange,
}: {
  label?: string;
  value: string;
  onChange: (time: string) => void;
}) {
  const styles = useStyles();
  const { hour, minute, pm } = parse(value);
  const [open, setOpen] = useState<'hour' | 'minute' | null>(null);
  const set = (next: Partial<{ hour: number; minute: number; pm: boolean }>) =>
    onChange(
      toTwentyFourHour(next.hour ?? hour, next.minute ?? minute, next.pm ?? pm),
    );

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {(['hour', 'minute'] as const).map((part, i) => {
          const shown = part === 'hour' ? String(hour) : pad(minute);
          const options = part === 'hour' ? HOURS : MINUTES;
          const current = part === 'hour' ? hour : minute;
          return (
            <View key={part} style={styles.column}>
              <View style={styles.boxRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    part === 'hour'
                      ? `Hour, ${hour}`
                      : `Minutes, ${pad(minute)}`
                  }
                  accessibilityState={{ expanded: open === part }}
                  onPress={() => setOpen(open === part ? null : part)}
                  style={[styles.box, open === part && styles.active]}
                >
                  <Text style={styles.boxText}>{value ? shown : '--'}</Text>
                </Pressable>
                {i === 0 && <Text style={styles.colon}>:</Text>}
              </View>
              {open === part && (
                <ScrollView
                  style={styles.list}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                >
                  {options.map(n => {
                    const on = !!value && n === current;
                    return (
                      <Pressable
                        key={n}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={
                          part === 'hour'
                            ? `Set hour ${n}`
                            : `Set minutes ${pad(n)}`
                        }
                        onPress={() => {
                          set(part === 'hour' ? { hour: n } : { minute: n });
                          setOpen(null);
                        }}
                        style={[styles.option, on && styles.optionOn]}
                      >
                        <Text
                          style={[styles.optionText, on && styles.optionTextOn]}
                        >
                          {part === 'hour' ? String(n) : pad(n)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          );
        })}
        <View style={styles.ampm} accessibilityRole="radiogroup">
          {(['AM', 'PM'] as const).map(part => {
            const on = !!value && (part === 'PM') === pm;
            return (
              <Pressable
                key={part}
                accessibilityRole="radio"
                accessibilityLabel={part}
                accessibilityState={{ checked: on }}
                onPress={() => set({ pm: part === 'PM' })}
                style={[styles.ampmButton, on && styles.ampmOn]}
              >
                <Text style={[styles.ampmText, on && styles.ampmTextOn]}>
                  {part}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    container: { gap: 6 },
    label: { fontSize: 13, fontWeight: typography.medium, color: colors.muted },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'flex-start',
      gap: 8,
    },
    column: { gap: 4 },
    boxRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    box: {
      width: 64,
      minHeight: 48,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 14,
      backgroundColor: colors.white,
      alignItems: 'center',
      justifyContent: 'center',
    },
    active: { borderColor: colors.brand, borderWidth: 1.5 },
    boxText: {
      fontSize: 18,
      fontWeight: typography.semibold,
      color: colors.ink,
    },
    colon: { fontSize: 18, fontWeight: typography.bold, color: colors.ink },
    ampm: {
      flexDirection: 'row',
      marginLeft: 4,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 14,
      overflow: 'hidden',
    },
    ampmButton: {
      minHeight: 46,
      paddingHorizontal: 14,
      justifyContent: 'center',
      backgroundColor: colors.white,
    },
    ampmOn: { backgroundColor: colors.brand },
    ampmText: {
      fontSize: 14,
      fontWeight: typography.semibold,
      color: colors.ink,
    },
    ampmTextOn: { color: colors.onPrimary },
    list: {
      width: 64,
      maxHeight: 200,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 14,
      backgroundColor: colors.white,
    },
    option: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
    optionOn: { backgroundColor: colors.brandSoft },
    optionText: { fontSize: 16, color: colors.ink },
    optionTextOn: { fontWeight: typography.semibold, color: colors.brand },
  }),
);
