import { themedStyles, useColors } from '../../theme/ThemeProvider';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import ActionButton from '../../components/ActionButton';
import NotificationBell from '../../components/NotificationBell';
import Icon from '../../components/Icon';
import Toast from '../../components/Toast';
import { useAuth } from '../../context/AuthContext';
import {
  useLandlordDemo,
  useRefreshProperties,
  type Property,
  type Unit,
} from '../../context/LandlordDemoContext';
import { typography } from '../../theme/typography';

type Props = NativeStackScreenProps<LandlordStackParamList, 'Dashboard'>;
type PillStyle = 'brand' | 'warn' | 'danger' | 'neutral';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
}

function plural(count: number, word: string, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`;
}

function deliveryText(delivery?: string) {
  if (delivery === 'email-accepted') return 'Mail server accepted invite';
  if (delivery === 'failed') return 'Email failed • revoke and resend';
  return 'Email not configured • revoke and resend';
}

function unitSummary(unit: Unit): {
  headline: string;
  detail: string;
  pill: { label: string; style: PillStyle };
} {
  const tenant = unit.tenant;
  const baseline = unit.baselineRecordedOn
    ? 'Baseline approved'
    : 'Baseline needed';
  if (!tenant) {
    return {
      headline: `Unit ${unit.name}`,
      detail: `No tenant yet • ${baseline}`,
      pill: { label: 'VACANT', style: 'neutral' },
    };
  }
  if (tenant.status === 'pending') {
    return {
      headline: `Unit ${unit.name} • ${tenant.email}`,
      detail: deliveryText(tenant.delivery),
      pill: { label: 'PENDING', style: 'warn' },
    };
  }
  if (tenant.status === 'declined') {
    return {
      headline: `Unit ${unit.name} • ${tenant.email}`,
      detail: 'Invite declined • check the email or invite someone else',
      pill: { label: 'DECLINED', style: 'danger' },
    };
  }
  return {
    headline: `Unit ${unit.name} • ${tenant.name || tenant.email}`,
    detail: baseline,
    pill: { label: 'JOINED', style: 'brand' },
  };
}

export default function LandlordDashboardScreen({ navigation }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const pillStyles = usePillStyles();
  const pillTextStyles = usePillTextStyles();
  const { user } = useAuth();
  const { properties, error, toast, dismissToast } =
    useLandlordDemo();
  useRefreshProperties();
  const name = user?.name?.trim().split(/\s+/)[0] || user?.email.split('@')[0] || 'there';
  const units = properties.flatMap(property =>
    property.units.map(unit => ({ property, unit })),
  );
  const openUnit = (property: Property, unit: Unit) =>
    navigation.navigate('EditUnit', {
      propertyId: property.id,
      unitId: unit.id,
    });

  const actions = [
    { label: 'Inspections', screen: 'InspectionCenter' },
    { label: 'Maintenance Requests', screen: 'MaintenanceRequests' },
  ] as const;

  return (
    <View style={styles.screen}>
      <ScreenContainer style={styles.content}>
        <ScreenTitle
          title={`${greeting()}, ${name}`}
          subtitle={
            properties.length
              ? `${plural(units.length, 'unit')} • ${plural(
                  properties.length,
                  'property',
                  'properties',
                )}`
              : 'No properties yet'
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

        {!properties.length ? (
          <>
            <View style={[styles.card, styles.emptyCard]}>
              <View style={styles.emptyIcon}>
                <Icon name="home" size={24} color={colors.brand} />
              </View>
              <Text style={styles.emptyTitle}>Add your first property</Text>
              <Text style={styles.emptyBody}>
                Add a property and its units, then invite your tenant by email
                to start tracking condition.
              </Text>
              <ActionButton
                title="+ Add property"
                onPress={() => navigation.navigate('AddProperty')}
                style={styles.emptyButton}
              />
            </View>
          </>
        ) : (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Properties</Text>
              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('AddProperty')}
                  style={({ pressed }) => [
                    styles.addButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.addButtonText}>+ Add property</Text>
                </Pressable>
              </View>
            </View>

            {properties.map(property => (
              <View key={property.id} style={[styles.card, styles.property]}>
                <View style={styles.propertyHeader}>
                  <Pressable accessibilityRole="button" style={styles.flex} onPress={() => navigation.navigate('Properties', { propertyId: property.id })}>
                    <Text style={styles.propertyName}>{property.street}</Text>
                    <Text style={styles.meta}>
                      {[[property.city, property.state].filter(Boolean).join(', '), plural(property.units.length, 'unit')]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Add unit to ${property.street}`}
                    onPress={() =>
                      navigation.navigate('AddProperty', {
                        propertyId: property.id,
                      })
                    }
                    hitSlop={8}
                  >
                    <Text style={styles.link}>+ Add unit</Text>
                  </Pressable>
                </View>
                {property.units.map(unit => {
                  const summary = unitSummary(unit);
                  return (
                    <Pressable
                      key={unit.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit Unit ${unit.name}`}
                      onPress={() => openUnit(property, unit)}
                      style={({ pressed }) => [
                        styles.unitRow,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.flex}>
                        <Text numberOfLines={1} style={styles.unitHeadline}>
                          {summary.headline}
                        </Text>
                        <Text style={styles.meta}>{summary.detail}</Text>
                      </View>
                      <View
                        style={[styles.pill, pillStyles[summary.pill.style]]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            pillTextStyles[summary.pill.style],
                          ]}
                        >
                          {summary.pill.label}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}

            <ActionButton
              title="View all properties"
              variant="secondary"
              onPress={() => navigation.navigate('Properties')}
            />
          </>
        )}

        <ActionButton
          title="Schedule inspection"
          onPress={() => navigation.navigate('ScheduleInspection')}
        />
        <View style={[styles.card, styles.actions]}>
          {actions.map((action, index) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              onPress={() => navigation.navigate(action.screen)}
              style={({ pressed }) => [
                styles.actionRow,
                index < actions.length - 1 && styles.divider,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.flex}>
                <Text style={styles.actionTitle}>{action.label}</Text>
              </View>
              <Icon name="chevron" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>

      </ScreenContainer>
      {toast && <Toast {...toast} onDismiss={dismissToast} />}
    </View>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: 28, paddingBottom: 96, gap: 18 },
  flex: { flex: 1, minWidth: 0, gap: 3 },
  error: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.errorTint,
    color: colors.error,
    fontSize: 14,
  },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 18,
  },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  pressed: { opacity: 0.7 },
  emptyCard: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 28,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 6,
    fontSize: 18,
    fontWeight: typography.bold,
    color: colors.ink,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.muted,
  },
  emptyButton: { marginTop: 10, alignSelf: 'stretch' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: typography.bold,
    color: colors.ink,
  },
  link: {
    fontSize: 13,
    fontWeight: typography.semibold,
    color: colors.brand,
  },
  addButton: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.white,
    justifyContent: 'center',
  },
  addButtonText: {
    fontSize: 13,
    fontWeight: typography.semibold,
    color: colors.brand,
  },
  property: { paddingHorizontal: 16, paddingBottom: 14 },
  propertyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  propertyName: {
    fontSize: 16,
    fontWeight: typography.bold,
    color: colors.ink,
  },
  meta: { fontSize: 12, lineHeight: 16, color: colors.muted },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 14,
  },
  unitHeadline: {
    fontSize: 14,
    fontWeight: typography.medium,
    color: colors.ink,
  },
  pill: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 10 },
  pillText: {
    fontSize: 11,
    fontWeight: typography.bold,
    letterSpacing: 0.3,
  },
  actions: { paddingHorizontal: 16 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  actionTitle: {
    fontSize: 15,
    fontWeight: typography.medium,
    color: colors.ink,
  },
}));

const usePillStyles = themedStyles((colors) => StyleSheet.create({
  danger: { backgroundColor: colors.errorTint },
  warn: { backgroundColor: colors.warnBg },
  brand: { backgroundColor: colors.brandTint },
  neutral: { backgroundColor: colors.divider },
}));

const usePillTextStyles = themedStyles((colors) => StyleSheet.create({
  danger: { color: colors.error },
  warn: { color: colors.warnText },
  brand: { color: colors.brand },
  neutral: { color: colors.muted },
}));
