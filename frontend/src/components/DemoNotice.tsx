import { themedStyles } from '../theme/ThemeProvider';
import { StyleSheet, Text } from 'react-native';

export default function DemoNotice() {
  const styles = useStyles();
  return (
    <Text style={styles.notice}>
      Demo · Sample records and dates. No property is assigned to this account.
      Nothing is captured, analyzed, or sent.
    </Text>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  notice: {
    color: colors.label,
    fontSize: 13,
    lineHeight: 19,
    marginVertical: 12,
  },
}));
