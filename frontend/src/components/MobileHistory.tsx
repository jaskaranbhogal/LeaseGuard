import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { themedStyles, useLayout } from '../theme/ThemeProvider';
import { listGuided } from '../services/guidedInspectionService';
import { listMaintenance } from '../services/maintenanceService';
import { listDocuments } from '../services/documentService';
import { unitActivity } from '../services/unitActivity';
import ActionButton from './ActionButton';
import { DocumentActions } from './InspectionDocuments';
import Icon from './Icon';
import StatusBadge from './StatusBadge';

export type HistoryBaseline = {
  unitId: string;
  title: string;
  at: string;
  photos?: number;
};
type Snapshot = {
  inspections: Awaited<ReturnType<typeof listGuided>>;
  maintenance: Awaited<ReturnType<typeof listMaintenance>>;
  documents: Awaited<ReturnType<typeof listDocuments>>;
};
const inspectionNames: Record<string, string> = {
  periodic: 'Routine inspection',
  'move-in': 'Move-in inspection',
  'move-out': 'Move-out inspection',
  'follow-up': 'Follow-up inspection',
};
function date(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function RecordCard({
  kind,
  title,
  detail,
  status,
  findings,
  onPress,
}: {
  kind: string;
  title: string;
  detail: string;
  status?: string;
  findings?: number;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.recordTop}>
        <Text style={styles.kind}>{kind}</Text>
        {status && <StatusBadge status={status} />}
      </View>
      <View style={styles.recordTop}>
        <View style={styles.body}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.meta}>{detail}</Text>
          {!!findings && (
            <Text style={styles.findings}>
              {findings} landlord-confirmed{' '}
              {findings === 1 ? 'finding' : 'findings'}
            </Text>
          )}
        </View>
        <Icon name="chevron" size={16} />
      </View>
    </Pressable>
  );
}

export default function MobileHistory({
  units,
  baselines,
  openBaseline,
  openInspection,
  openMaintenance,
}: {
  units?: Set<string>;
  baselines: HistoryBaseline[];
  openBaseline: (unit: string) => void;
  openInspection: (id: string) => void;
  openMaintenance: (id: string, draft?: boolean) => void;
}) {
  const layout = useLayout();
  const styles = useStyles();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [showActivity, setShowActivity] = useState(false);
  const load = useCallback(async (previous?: Snapshot) => {
    setBusy(true);
    setError('');
    try {
      const [inspections, maintenance, documents] = await Promise.all([
        !previous || previous.inspections.next
          ? listGuided(previous?.inspections.next || undefined)
          : { inspections: [], next: null },
        !previous || previous.maintenance.next
          ? listMaintenance(previous?.maintenance.next || undefined)
          : { requests: [], next: null },
        !previous || previous.documents.next
          ? listDocuments('', previous?.documents.next || undefined)
          : { documents: [], next: null },
      ]);
      setSnapshot({
        inspections: {
          ...inspections,
          inspections: [
            ...(previous?.inspections.inspections || []),
            ...inspections.inspections,
          ],
        },
        maintenance: {
          ...maintenance,
          requests: [
            ...(previous?.maintenance.requests || []),
            ...maintenance.requests,
          ],
        },
        documents: {
          ...documents,
          documents: [
            ...(previous?.documents.documents || []),
            ...documents.documents,
          ],
        },
      });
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
  const includes = (id: string) => !units || units.has(id);
  const inspections = (snapshot?.inspections.inspections || []).filter(item =>
    includes(item.unit_id),
  );
  const maintenance = (snapshot?.maintenance.requests || []).filter(item =>
    includes(item.unit_id),
  );
  const reports = (snapshot?.documents.documents || []).filter(
    item => item.kind === 'inspection-report' && includes(item.unit_id),
  );
  const selectedBaselines = baselines.filter(item => includes(item.unitId));
  const events = unitActivity(inspections, maintenance, reports);
  const comparison = inspections.find(
    item =>
      item.inspection_type === 'move-out' &&
      item.has_comparison &&
      ['submitted', 'reviewed'].includes(item.status),
  );

  return (
    <>
      {!!error && (
        <Text accessibilityRole="alert" style={layout.error}>
          {error}
        </Text>
      )}
      {!!error && (
        <ActionButton
          title="Retry history"
          variant="secondary"
          disabled={busy}
          onPress={() => load()}
        />
      )}
      {busy && !snapshot && <Text style={layout.muted}>Loading history…</Text>}
      {snapshot &&
        !selectedBaselines.length &&
        !inspections.length &&
        !maintenance.length &&
        !reports.length && (
          <Text style={layout.muted}>No saved records for this selection.</Text>
        )}
      {selectedBaselines.map(item => (
        <RecordCard
          key={item.unitId}
          kind="Move-in"
          title="Baseline condition"
          detail={[
            item.title,
            date(item.at),
            item.photos !== undefined ? `${item.photos} photos` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
          onPress={() => openBaseline(item.unitId)}
        />
      ))}
      {inspections.map(item => (
        <RecordCard
          key={item.id}
          kind="Inspection"
          title={inspectionNames[item.inspection_type] || 'Inspection'}
          detail={`${item.property} · Unit ${item.unit} · ${date(
            item.submitted_at || item.due_at,
          )} · ${item.progress} of ${item.required} photos`}
          status={item.status}
          findings={item.confirmed_finding_count}
          onPress={() => openInspection(item.id)}
        />
      ))}
      {maintenance.map(item => (
        <RecordCard
          key={item.id}
          kind="Maintenance"
          title={item.area}
          detail={`${item.property} · Unit ${item.unit} · ${date(
            item.submitted_at || item.created_at,
          )} · ${
            item.photos.filter(photo => photo.state === 'ready').length
          } photos`}
          status={item.status}
          onPress={() => openMaintenance(item.id, item.status === 'draft')}
        />
      ))}
      {comparison && (
        <RecordCard
          kind="Comparison"
          title="Move-in and move-out"
          detail={`${comparison.property} · Unit ${comparison.unit}`}
          onPress={() => openInspection(comparison.id)}
        />
      )}
      {reports.map(item => (
        <View key={item.id} style={styles.card}>
          <Text style={styles.kind}>Finalized report</Text>
          <Text style={styles.title}>{item.name}</Text>
          <Text style={styles.meta}>
            {item.property} · Unit {item.unit} ·{' '}
            {date(item.inspection_date || item.created_at)}
          </Text>
          <DocumentActions id={item.id} />
        </View>
      ))}
      {(snapshot?.inspections.next ||
        snapshot?.maintenance.next ||
        snapshot?.documents.next) && (
        <ActionButton
          title="Load older records"
          variant="secondary"
          disabled={busy}
          onPress={() => load(snapshot)}
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showActivity }}
        style={styles.card}
        onPress={() => setShowActivity(open => !open)}
      >
        <View style={styles.recordTop}>
          <Text style={[styles.title, styles.body]}>Recent activity</Text>
          <Icon name="chevron" size={16} />
        </View>
      </Pressable>
      {showActivity &&
        (events.length ? (
          events
            .slice(0, 10)
            .map(event => (
              <RecordCard
                key={event.key}
                kind="Activity"
                title={event.title}
                detail={`${event.description} · ${new Date(
                  event.when,
                ).toLocaleString()}`}
                onPress={() =>
                  (event.kind === 'maintenance'
                    ? openMaintenance
                    : openInspection)(event.id)
                }
              />
            ))
        ) : (
          <Text style={layout.muted}>No recorded activity yet.</Text>
        ))}
    </>
  );
}

const useStyles = themedStyles(colors =>
  StyleSheet.create({
    card: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 16,
      padding: 14,
      gap: 6,
      backgroundColor: colors.surface,
    },
    recordTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    kind: { fontSize: 12, fontWeight: '600', color: colors.brand },
    title: { fontSize: 16, fontWeight: '600', color: colors.ink },
    meta: { fontSize: 13, color: colors.muted, lineHeight: 19 },
    findings: { fontSize: 13, color: colors.ink },
    body: { flex: 1, gap: 3 },
    pressed: { opacity: 0.72 },
  }),
);
