import { useColors, useLayout } from '../theme/ThemeProvider';
import { ActivityIndicator, Text, View } from 'react-native';

export default function StateCard({
  title,
  message,
  loading = false,
}: {
  title: string;
  message?: string;
  loading?: boolean;
}) {
  const layout = useLayout();
  const colors = useColors();
  return (
    <View style={layout.card} accessibilityLiveRegion="polite">
      {loading && (
        <ActivityIndicator color={colors.brand} accessibilityLabel={title} />
      )}
      <Text style={layout.sectionTitle}>{title}</Text>
      {!!message && <Text style={layout.muted}>{message}</Text>}
    </View>
  );
}
