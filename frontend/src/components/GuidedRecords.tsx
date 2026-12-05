import { themedStyles, useColors, useLayout } from '../theme/ThemeProvider';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ActionButton from './ActionButton';
import Icon from './Icon';
import { typography } from '../theme/typography';
import StateCard from './StateCard';
import StatusBadge from './StatusBadge';
import ProgressBar from './ProgressBar';
import {
  listGuided,
  GuidedInspection,
} from '../services/guidedInspectionService';
export default function GuidedRecords({
  onOpen,
  tenant = false,
  showTitle = true,
}: {
  onOpen: (id: string) => void;
  tenant?: boolean;
  showTitle?: boolean;
}) {
  const styles = useStyles();
  const layout = useLayout();
  const colors = useColors();
  const [records, setRecords] = useState<GuidedInspection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [next, setNext] = useState<string | null>(null);
  const load = useCallback(async (cursor?: string) => {
    setLoading(true);
    try {
      const data = await listGuided(cursor);
      setRecords(old =>
        cursor ? [...old, ...data.inspections] : data.inspections,
      );
      setNext(data.next);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  return (
    <View style={styles.list}>
      <View style={styles.headerRow}>
        {showTitle ? (
          <Text style={styles.title}>Photo inspections</Text>
        ) : (
          <View />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh inspections"
          disabled={loading}
          onPress={() => load()}
          hitSlop={8}
        >
          <Text style={styles.link}>Refresh</Text>
        </Pressable>
      </View>
      {!!error && (
        <Text style={layout.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {loading && !records.length && (
        <StateCard title="Loading inspections…" loading />
      )}
      {!loading && !records.length && !error && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No assigned inspections yet</Text>
          <Text style={styles.description}>
            {tenant
              ? 'Your landlord needs to assign a photo inspection to your account and unit before you can start.'
              : 'Assign a photo inspection to a verified unit and tenant to get started.'}
          </Text>
          {tenant && (
            <Text style={styles.description}>
              Once assigned, a Start guided inspection button will appear here.
              Maintenance reports are separate from inspections.
            </Text>
          )}
        </View>
      )}
      {records.map(r => {
        const label = tenant
          ? r.status === 'assigned'
            ? 'Start guided inspection'
            : ['draft', 'retake'].includes(r.status)
            ? 'Resume guided inspection'
            : 'View submitted inspection'
          : `Open ${r.inspection_type} inspection`;
        const primary =
          tenant && ['assigned', 'draft', 'retake'].includes(r.status);
        return (
          <View key={r.id} style={styles.card}>
            <View style={styles.topRow}>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>
                  {`${TYPE_TITLES[r.inspection_type] || 'Photo'} inspection`}
                </Text>
                <Text style={styles.meta}>{`${r.property} • ${r.unit}`}</Text>
              </View>
              <View style={styles.badges}>
                {r.overdue && <StatusBadge status="overdue" />}
                <StatusBadge status={r.status} />
              </View>
            </View>
            <ProgressBar value={r.required ? r.progress / r.required : 0} />
            <Text style={styles.meta}>
              {`Due ${new Date(r.due_at).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })} • ${r.progress} of ${r.required} photos saved${
                r.upcoming && !r.overdue ? ' • Upcoming' : ''
              }`}
            </Text>
            {primary ? (
              <ActionButton
                title={label}
                compact
                onPress={() => onOpen(r.id)}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpen(r.id)}
                hitSlop={8}
                style={styles.openRow}
              >
                <Text style={styles.link}>{label}</Text>
                <Icon name="chevron" size={16} color={colors.brand} />
              </Pressable>
            )}
          </View>
        );
      })}
      {next && (
        <Pressable
          accessibilityRole="button"
          onPress={() => load(next)}
          hitSlop={8}
          style={styles.more}
        >
          <Text style={styles.link}>Load older inspections</Text>
        </Pressable>
      )}
    </View>
  );
}

const TYPE_TITLES: Record<string, string> = {
  'move-in': 'Move-in',
  periodic: 'Routine',
  'move-out': 'Move-out',
  'follow-up': 'Follow-up',
};

const useStyles = themedStyles((colors, layout) => StyleSheet.create({
  list: { gap: 12 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  card: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 10,
    backgroundColor: colors.white,
    borderRadius: 18,
  },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  flex: { flex: 1, minWidth: 0, gap: 3 },
  badges: { alignItems: 'flex-end', gap: 4 },
  title: { fontSize: 16, fontWeight: typography.bold, color: colors.ink },
  cardTitle: {
    fontSize: 15,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  meta: { fontSize: 12, lineHeight: 17, color: colors.muted },
  description: { ...layout.muted },
  link: {
    fontSize: 14,
    fontWeight: typography.semibold,
    color: colors.brand,
  },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  more: { alignSelf: 'center', paddingVertical: 8 },
}));
