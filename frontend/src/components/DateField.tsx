import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { useColors } from '../theme/ThemeProvider';
import { formatLocalDate } from '../utils/landlordValidation';
import type { DateFieldProps } from './DateField.types';
import ActionButton from './ActionButton';

export default function DateField({
  label,
  value,
  minimum,
  maximum,
  onChangeText,
}: DateFieldProps) {
  const colors = useColors();
  const [month, setMonth] = useState<Date>();
  const [year, selectedMonth, day] = (value || minimum).split('-').map(Number);
  const calendarYear = month?.getFullYear() ?? year;
  const calendarMonth = month?.getMonth() ?? selectedMonth - 1;
  const renderMonth = (offset: number) =>
    new Date(calendarYear, calendarMonth + offset, 1);
  const start = renderMonth(0).getDay();
  const length = new Date(calendarYear, calendarMonth + 1, 0).getDate();

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.label }}>{label}</Text>
      <ActionButton
        title={
          value
            ? new Date(year, selectedMonth - 1, day).toLocaleDateString()
            : 'Choose a date'
        }
        variant="secondary"
        onPress={() => setMonth(new Date(year, selectedMonth - 1, 1))}
      />
      <Modal
        visible={Boolean(month)}
        transparent
        onRequestClose={() => setMonth(undefined)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: 18,
            backgroundColor: colors.overlay,
          }}
        >
          <View
            accessibilityViewIsModal
            style={{
              padding: 16,
              borderRadius: 14,
              backgroundColor: colors.surface,
              gap: 10,
              width: '100%',
              maxWidth: 420,
              alignSelf: 'center',
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                color: colors.ink,
                textAlign: 'center',
                fontSize: 18,
                fontWeight: '600',
              }}
            >
              {renderMonth(0).toLocaleDateString(undefined, {
                month: 'long',
                year: 'numeric',
              })}
            </Text>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between' }}
            >
              <ActionButton
                compact
                title="Previous month"
                variant="secondary"
                disabled={
                  formatLocalDate(new Date(calendarYear, calendarMonth, 0)) <
                  minimum
                }
                onPress={() => setMonth(renderMonth(-1))}
              />
              <ActionButton
                compact
                title="Next month"
                variant="secondary"
                disabled={Boolean(
                  maximum && formatLocalDate(renderMonth(1)) > maximum,
                )}
                onPress={() => setMonth(renderMonth(1))}
              />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Array.from({ length: 7 }, (_, i) => (
                <Text
                  key={i}
                  style={{
                    width: '14.2857%',
                    color: colors.muted,
                    textAlign: 'center',
                  }}
                >
                  {new Date(2024, 0, 7 + i).toLocaleDateString(undefined, {
                    weekday: 'narrow',
                  })}
                </Text>
              ))}
              {Array.from({ length: start + length }, (_, i) => {
                if (i < start)
                  return <View key={i} style={{ width: '14.2857%' }} />;
                const date = new Date(
                  calendarYear,
                  calendarMonth,
                  i - start + 1,
                );
                const iso = formatLocalDate(date);
                const disabled =
                  iso < minimum || Boolean(maximum && iso > maximum);
                return (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel={date.toDateString()}
                    accessibilityState={{ selected: iso === value, disabled }}
                    disabled={disabled}
                    onPress={() => {
                      onChangeText(iso);
                      setMonth(undefined);
                    }}
                    style={{
                      width: '14.2857%',
                      minHeight: 44,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 6,
                      backgroundColor:
                        iso === value ? colors.primary : colors.surface,
                    }}
                  >
                    <Text
                      style={{
                        color: iso === value ? colors.onPrimary : colors.ink,
                        opacity: disabled ? 0.38 : 1,
                      }}
                    >
                      {date.getDate()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ActionButton
              title="Cancel"
              variant="secondary"
              onPress={() => setMonth(undefined)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}
