import { useColors } from '../theme/ThemeProvider';
import type { DateFieldProps } from './DateField.types';
export default function DateField({
  label,
  value,
  minimum,
  maximum,
  onChangeText,
}: DateFieldProps) {
  const colors = useColors();
  return (
    <label style={{ display: 'grid', gap: 6, color: colors.label }}>
      {label}
      <input
        type="date"
        value={value}
        min={minimum}
        max={maximum}
        onChange={event => onChangeText(event.currentTarget.value)}
        style={{
          minHeight: 44,
          padding: '8px 12px',
          borderRadius: 8,
          border: `1px solid ${colors.border}`,
          background: colors.input,
          color: colors.ink,
        }}
      />
    </label>
  );
}
