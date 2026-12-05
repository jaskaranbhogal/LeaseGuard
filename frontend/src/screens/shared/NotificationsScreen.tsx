import { useNotifications } from '../../context/NotificationContext';
import { themedStyles, useColors, useLayout } from '../../theme/ThemeProvider';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type {
  LandlordStackParamList,
  TenantStackParamList,
} from '../../navigation/types';
import { useAuth } from '../../context/AuthContext';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import ScreenContainer from '../../components/ScreenContainer';
import Icon from '../../components/Icon';
import ScreenTitle from '../../components/ScreenTitle';
import StateCard from '../../components/StateCard';
import { typography } from '../../theme/typography';
import {
  guidedNotifications,
} from '../../services/guidedInspectionService';
export default function NotificationsScreen() {
  const styles = useStyles();
  const layout = useLayout();
  const colors = useColors();
  const navigation =
    useNavigation<
      NativeStackNavigationProp<
        Pick<LandlordStackParamList, 'AIInspectionReview' | 'SavedMaintenanceDetail'> &
          Pick<TenantStackParamList, 'GuidedInspection'>
      >
    >();
  const { user } = useAuth();
  const { markRead, refresh } = useNotifications();
  const [records, setRecords] = useState<
    Awaited<ReturnType<typeof guidedNotifications>>['notifications']
  >([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRecords((await guidedNotifications()).notifications);
      refresh();
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [refresh]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  async function mark(id: string) {
    if (marking) return;
    setMarking(id);
    try {
      await markRead(id);
      setRecords(items => items.map(item => item.id === id ? { ...item, read: true } : item));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMarking(null);
    }
  }
  function open(inspectionId: string, maintenanceRequestId?: string) {
    if (maintenanceRequestId && user?.role === 'landlord') {
      (navigation as NativeStackNavigationProp<LandlordStackParamList>).navigate(
        'SavedMaintenanceDetail', { requestId: maintenanceRequestId },
      );
      return;
    }
    if (maintenanceRequestId && user?.role === 'tenant') {
      (navigation as NativeStackNavigationProp<TenantStackParamList>).navigate('MaintenanceDetail', { requestId: maintenanceRequestId });
      return;
    }
    if (!inspectionId) return;
    if (user?.role === 'landlord')
      (
        navigation as NativeStackNavigationProp<LandlordStackParamList>
      ).navigate('AIInspectionReview', { inspectionId });
    else
      (navigation as NativeStackNavigationProp<TenantStackParamList>).navigate(
        'GuidedInspection',
        { inspectionId },
      );
  }
  const today = new Date().toDateString();
  const groups = [
    {
      title: 'Today',
      items: records.filter(
        n => new Date(n.created_at).toDateString() === today,
      ),
    },
    {
      title: 'Earlier',
      items: records.filter(
        n => new Date(n.created_at).toDateString() !== today,
      ),
    },
  ].filter(g => g.items.length);
  return (
    <ScreenContainer style={styles.content}>
      <ScreenTitle
        title="Notifications"
        subtitle="Inspection and maintenance updates for your account."
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh notifications"
            disabled={loading}
            onPress={load}
            hitSlop={8}
          >
            <Text style={[styles.link, loading && styles.dim]}>
              {loading ? 'Loading…' : 'Refresh'}
            </Text>
          </Pressable>
        }
      />
      <Text style={styles.note}>
        In-app updates. Email and push delivery are not enabled.
      </Text>
      {!!error && (
        <Text style={layout.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {loading && !records.length && (
        <StateCard title="Loading notifications…" loading />
      )}
      {!loading && !error && !records.length && (
        <StateCard
          title="You're all caught up"
          message="No inspection notifications. New inspection activity will appear here."
        />
      )}
      {groups.map(group => (
        <View key={group.title} style={styles.group}>
          <Text style={styles.groupTitle}>{group.title.toUpperCase()}</Text>
          {group.items.map(n => (
            <View key={n.id} style={[styles.card, !n.read && styles.unread]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={n.maintenance_request_id ? 'Open maintenance request' : 'Open inspection'}
                disabled={Boolean(marking)}
                onPress={async () => {
                  if (!n.read) await mark(n.id);
                  open(n.inspection_id, n.maintenance_request_id);
                }}
                style={({ pressed }) => [styles.row, pressed && styles.dim]}
              >
                <View style={[styles.dot, n.read && styles.dotRead]} />
                <View style={styles.text}>
                  <Text style={[styles.message, !n.read && styles.bold]}>
                    {n.message}
                  </Text>
                  <Text style={styles.time}>
                    {new Date(n.created_at).toLocaleString()}
                    {n.read ? ' • Read' : ''}
                  </Text>
                </View>
                <Icon name="chevron" size={18} color={colors.muted} />
              </Pressable>
              {!n.read && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Mark read"
                  disabled={!!marking}
                  onPress={() => mark(n.id)}
                  hitSlop={8}
                  style={styles.markRead}
                >
                  <Text style={[styles.link, !!marking && styles.dim]}>
                    {marking === n.id ? 'Saving…' : 'Mark read'}
                  </Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      ))}
    </ScreenContainer>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  content: { gap: 14 },
  note: { fontSize: 13, lineHeight: 19, color: colors.muted },
  link: { fontSize: 14, fontWeight: typography.semibold, color: colors.brand },
  dim: { opacity: 0.6 },
  group: { gap: 10 },
  groupTitle: {
    fontSize: 12,
    fontWeight: typography.semibold,
    letterSpacing: 0.6,
    color: colors.muted,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 16,
    backgroundColor: colors.white,
    padding: 14,
    gap: 8,
  },
  unread: { borderColor: colors.brandSoftBorder },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 6,
    backgroundColor: colors.brand,
  },
  dotRead: { backgroundColor: colors.cardBorder },
  text: { flex: 1, minWidth: 0, gap: 4 },
  message: { fontSize: 14, lineHeight: 20, color: colors.ink },
  bold: { fontWeight: typography.semibold },
  time: { fontSize: 12, color: colors.muted },
  markRead: { alignSelf: 'flex-start', marginLeft: 19 },
}));
