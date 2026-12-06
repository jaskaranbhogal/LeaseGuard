import { themedStyles, useColors } from '../../theme/ThemeProvider';
import { useCallback } from 'react';
import { Platform, Pressable, Text, View, StyleSheet } from 'react-native';
import {
  useFocusEffect,
  type CompositeScreenProps,
} from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type {
  TenantStackParamList,
  TenantTabParamList,
} from '../../navigation/types';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import ActionButton from '../../components/ActionButton';
import { openDocuments } from '../../navigation/openDocuments';
import NotificationBell from '../../components/NotificationBell';
import Icon from '../../components/Icon';
import GuidedRecords from '../../components/GuidedRecords';
import { MaintenanceRecords } from '../../components/MaintenanceRecords';
import { useAuth } from '../../context/AuthContext';
import { useTenantDemo } from '../../context/TenantDemoContext';
import { typography } from '../../theme/typography';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TenantTabParamList, 'Home'>,
  NativeStackScreenProps<TenantStackParamList>
>;

export default function TenantDashboardScreen({ navigation }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const { user } = useAuth();
  const { unit, error, refresh } = useTenantDemo();
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const actions = [
    {
      label: 'Report maintenance',
      detail: 'Photo or video',
      glyph: '!',
      tint: colors.warnBg,
      color: colors.warnText,
      onPress: () => navigation.navigate('ReportMaintenance'),
    },
    {
      label: 'In-person appointments',
      detail: 'For in-person visits',
      glyph: '◷',
      tint: colors.brandSoft,
      color: colors.brand,
      onPress: () => navigation.navigate('Appointments'),
    },
    {
      label: 'Unit history',
      detail: 'Inspections and repairs',
      glyph: '≡',
      tint: colors.successTint,
      color: colors.successText,
      onPress: () => navigation.navigate('History'),
    },
  ];

  return (
    <ScreenContainer style={styles.content}>
      <ScreenTitle
        title={`Hi, ${user?.name?.split(' ')[0] || 'tenant'}`}
        subtitle={
          unit ? `${unit.street} • Unit ${unit.unit}` : 'No unit linked yet'
        }
        right={
          <NotificationBell
            onPress={() => navigation.navigate('Notifications')}
          />
        }
      />

      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}

      {!unit ? (
        <View style={[styles.card, styles.waiting]}>
          <View style={styles.iconCircle}>
            <Icon name="home" size={24} color={colors.brand} />
          </View>
          <Text style={styles.waitingTitle}>Waiting for an invite</Text>
          <Text style={styles.waitingBody}>
            {`Ask your landlord to invite ${user?.email}. Sign in with that email and enter the invitation code to join your unit.`}
          </Text>
          <ActionButton
            title="Check again"
            onPress={refresh}
            style={styles.stretch}
          />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View move-in baseline"
          onPress={() =>
            navigation.navigate('TenantBaseline', { unitId: unit.unitId })
          }
          style={({ pressed }) => [
            styles.card,
            styles.unitCard,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.iconCircleSmall}>
            <Icon name="home" size={20} color={colors.brand} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.unitTitle}>
              {`${unit.street} • Unit ${unit.unit}`}
            </Text>
            <Text style={styles.meta}>View move-in baseline</Text>
          </View>
          <Icon name="chevron" size={18} color={colors.muted} />
        </Pressable>
      )}

      <Text style={styles.sectionTitle}>Your inspections</Text>
      <GuidedRecords
        showTitle={false}
        tenant
        onOpen={inspectionId =>
          navigation.navigate('GuidedInspection', { inspectionId })
        }
      />

      <Text style={styles.sectionTitle}>Quick actions</Text>
      <View style={styles.tiles}>
        {actions.map(action => (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            onPress={action.onPress}
            style={({ pressed }) => [
              styles.card,
              styles.tile,
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.tileIcon, { backgroundColor: action.tint }]}>
              <Text style={[styles.tileGlyph, { color: action.color }]}>
                {action.glyph}
              </Text>
            </View>
            <Text style={styles.actionTitle}>{action.label}</Text>
            <Text style={styles.meta}>{action.detail}</Text>
          </Pressable>
        ))}
      </View>

      <ActionButton
        title="Documents"
        variant="secondary"
        onPress={() =>
          Platform.OS === 'web'
            ? openDocuments('tenant')
            : navigation.navigate('Documents')
        }
      />
      <Text style={styles.sectionTitle}>Maintenance</Text>
      <MaintenanceRecords
        showTitle={false}
        onOpen={requestId =>
          navigation.navigate('MaintenanceDetail', { requestId })
        }
        onResume={draftId =>
          navigation.navigate('ReportMaintenance', { draftId })
        }
      />
    </ScreenContainer>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  content: { paddingTop: 28, paddingBottom: 96, gap: 18 },
  flex: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { opacity: 0.7 },
  error: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.errorTint,
    color: colors.error,
    fontSize: 14,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 18,
    backgroundColor: colors.white,
  },
  waiting: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitingTitle: {
    marginTop: 6,
    fontSize: 18,
    fontWeight: typography.bold,
    color: colors.ink,
  },
  waitingBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.muted,
  },
  stretch: { marginTop: 10, alignSelf: 'stretch' },
  unitCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  iconCircleSmall: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitTitle: {
    fontSize: 15,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  meta: { fontSize: 12, lineHeight: 16, color: colors.muted },
  sectionTitle: {
    fontSize: 16,
    fontWeight: typography.bold,
    color: colors.ink,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: '45%', padding: 14, gap: 4 },
  tileIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  tileGlyph: { fontSize: 16, fontWeight: typography.bold },
  actionTitle: {
    fontSize: 15,
    fontWeight: typography.medium,
    color: colors.ink,
  },
}));
