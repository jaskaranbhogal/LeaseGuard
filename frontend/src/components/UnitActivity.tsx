import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useLayout } from '../theme/ThemeProvider';
import { listGuided } from '../services/guidedInspectionService';
import { listMaintenance } from '../services/maintenanceService';
import { listDocuments } from '../services/documentService';
import { unitActivity } from '../services/unitActivity';
import ActionButton from './ActionButton';
import { DocumentActions } from './InspectionDocuments';

export default function UnitActivity({
  inspection,
  maintenance,
}: {
  inspection: (id: string) => void;
  maintenance: (id: string) => void;
}) {
  const layout = useLayout();
  const [events, setEvents] = useState<ReturnType<typeof unitActivity>>();
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    try {
      const [inspections, requests, documents] = await Promise.all([
        listGuided(),
        listMaintenance(),
        listDocuments(),
      ]);
      setEvents(
        unitActivity(
          inspections.inspections,
          requests.requests,
          documents.documents,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  return (
    <View style={layout.card}>
      <Text style={layout.sectionTitle}>Recent activity</Text>
      {!!error && (
        <Text accessibilityRole="alert" style={layout.error}>
          {error}
        </Text>
      )}
      {!!error && (
        <ActionButton
          title="Retry activity"
          variant="secondary"
          onPress={refresh}
        />
      )}
      {!error && !events && <Text style={layout.muted}>Loading activity…</Text>}
      {!error && events?.length === 0 && (
        <Text style={layout.muted}>No recorded activity yet.</Text>
      )}
      {events?.slice(0, 10).map(event => (
        <View key={event.key}>
          <Text style={layout.body}>{event.title}</Text>
          <Text style={layout.muted}>
            {event.description} · {new Date(event.when).toLocaleString()}
          </Text>
          {event.kind === 'report' ? (
            <DocumentActions id={event.id} />
          ) : (
            <ActionButton
              compact
              variant="link"
              title="View record"
              onPress={() =>
                (event.kind === 'inspection' ? inspection : maintenance)(
                  event.id,
                )
              }
            />
          )}
        </View>
      ))}
    </View>
  );
}
