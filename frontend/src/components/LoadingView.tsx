import { themedStyles, useColors } from '../theme/ThemeProvider';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

export default function LoadingView() {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.wrap} accessibilityLabel="Loading">
      <ActivityIndicator size="large" color={colors.brand} />
    </View>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
}));
