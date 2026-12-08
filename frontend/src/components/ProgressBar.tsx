import { themedStyles } from '../theme/ThemeProvider';
import { StyleSheet, View } from 'react-native';

export default function ProgressBar({ value }: { value: number }) {
  const styles = useStyles();
  const percent = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.divider,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.brand },
}));
