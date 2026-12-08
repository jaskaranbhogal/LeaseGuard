import { openDocument } from '../services/openDocument';
import { useAuth } from '../context/AuthContext';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useLayout } from '../theme/ThemeProvider';
import { listDocuments, type DocumentRow } from '../services/documentService';
import ActionButton from './ActionButton';

export function DocumentActions({ id }: { id: string }) {
  const layout = useLayout();
  const { user } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function open(download: boolean) {
    setError('');
    setBusy(true);
    try {
      if (user?.role !== 'landlord' && user?.role !== 'tenant')
        throw new Error('Sign in again.');
      await openDocument(id, download, user.role);
    } catch {
      setError('The document is unavailable. Try opening it again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ActionButton
        compact
        variant="secondary"
        title="View PDF"
        disabled={busy}
        onPress={() => open(false)}
      />
      <ActionButton
        compact
        variant="link"
        title="Download PDF"
        disabled={busy}
        onPress={() => open(true)}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={layout.error}>
          {error}
        </Text>
      )}
    </>
  );
}

export default function InspectionDocuments({
  reportsOnly = false,
}: {
  reportsOnly?: boolean;
}) {
  const layout = useLayout();
  const [items, setItems] = useState<DocumentRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (before?: string) => {
    setBusy(true);
    setError('');
    try {
      const page = await listDocuments('', before);
      setItems(previous =>
        before ? [...previous, ...page.documents] : page.documents,
      );
      setNext(page.next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  const visible = reportsOnly
    ? items.filter(item => item.kind === 'inspection-report')
    : items;
  return (
    <View style={layout.card}>
      <Text style={layout.sectionTitle}>
        {reportsOnly ? 'Finalized inspection reports' : 'Available documents'}
      </Text>
      {!!error && (
        <>
          <Text accessibilityRole="alert" style={layout.error}>
            {error}
          </Text>
          <ActionButton
            title="Retry documents"
            variant="secondary"
            onPress={() => load()}
          />
        </>
      )}
      {busy && <Text style={layout.muted}>Loading documents…</Text>}
      {!busy && !error && !visible.length && (
        <Text style={layout.muted}>No documents on this page.</Text>
      )}
      {visible.map(item => (
        <View key={item.id} style={layout.card}>
          <Text style={layout.sectionTitle}>{item.name}</Text>
          <Text style={layout.muted}>
            {item.property} · {item.unit} ·{' '}
            {new Date(
              item.inspection_date || item.created_at,
            ).toLocaleDateString()}
          </Text>
          <DocumentActions id={item.id} />
        </View>
      ))}
      {!!next && (
        <ActionButton
          title="Load older documents"
          disabled={busy}
          variant="secondary"
          onPress={() => load(next)}
        />
      )}
    </View>
  );
}
