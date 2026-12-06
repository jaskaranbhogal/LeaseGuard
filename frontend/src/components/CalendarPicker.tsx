import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from './Icon';
import { toIsoDate } from '../utils/dates';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function parse(iso?: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 ? date : undefined;
}

export default function CalendarPicker({
  value,
  onChange,
  minDate,
  label = 'Pick a date',
}: {
  value?: string;
  onChange: (iso: string) => void;
  minDate?: string;
  label?: string;
}) {
  const selected = parse(value);
  const start = selected || new Date();
  const [view, setView] = useState({
    year: start.getFullYear(),
    month: start.getMonth(),
  });
  const min = minDate ? parse(minDate) : undefined;

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1).getDay();
    const count = new Date(view.year, view.month + 1, 0).getDate();
    const days: (Date | null)[] = Array(first).fill(null);
    for (let d = 1; d <= count; d++)
      days.push(new Date(view.year, view.month, d));
    while (days.length % 7) days.push(null);
    return days;
  }, [view]);

  const minMonth = min ? min.getFullYear() * 12 + min.getMonth() : -Infinity;
  const canGoBack = view.year * 12 + view.month > minMonth;
  const today = toIsoDate(new Date());

  function shift(by: number) {
    const next = new Date(view.year, view.month + by, 1);
    setView({ year: next.getFullYear(), month: next.getMonth() });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          disabled={!canGoBack}
          onPress={() => shift(-1)}
          hitSlop={8}
          style={[styles.arrow, !canGoBack && styles.dim]}
        >
          <Icon name="back" size={18} color={colors.ink} />
        </Pressable>
        <Text style={styles.month}>{`${MONTHS[view.month]} ${view.year}`}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          onPress={() => shift(1)}
          hitSlop={8}
          style={[styles.arrow, styles.flip]}
        >
          <Icon name="back" size={18} color={colors.ink} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={[styles.cell, styles.weekday]}>
            {d}
          </Text>
        ))}
        {cells.map((date, i) => {
          if (!date) return <View key={i} style={styles.cell} />;
          const iso = toIsoDate(date);
          const disabled = !!min && date < min;
          const on = iso === value;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={`Choose ${
                MONTHS[date.getMonth()]
              } ${date.getDate()}, ${date.getFullYear()}`}
              accessibilityState={{ selected: on, disabled }}
              disabled={disabled}
              onPress={() => onChange(iso)}
              style={styles.cell}
            >
              <View
                style={[
                  styles.day,
                  iso === today && styles.today,
                  on && styles.selected,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    disabled && styles.disabledText,
                    on && styles.selectedText,
                  ]}
                >
                  {date.getDate()}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 16,
    backgroundColor: colors.white,
    padding: 12,
    gap: 8,
  },
  label: { fontSize: 13, fontWeight: typography.semibold, color: colors.muted },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  arrow: { padding: 6 },
  flip: { transform: [{ rotate: '180deg' }] },
  dim: { opacity: 0.3 },
  month: { fontSize: 16, fontWeight: typography.semibold, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekday: {
    aspectRatio: undefined,
    paddingVertical: 4,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: typography.semibold,
    color: colors.muted,
  },
  day: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { borderWidth: 1, borderColor: colors.brand },
  selected: { backgroundColor: colors.brand, borderColor: colors.brand },
  dayText: { fontSize: 14, color: colors.ink },
  disabledText: { color: colors.cardBorder },
  selectedText: { color: colors.white, fontWeight: typography.semibold },
});
