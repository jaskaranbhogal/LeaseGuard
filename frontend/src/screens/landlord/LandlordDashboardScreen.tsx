import { themedStyles, useColors } from '../../theme/ThemeProvider';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import ActionButton from '../../components/ActionButton';
import { openDocuments } from '../../navigation/openDocuments';
import NotificationBell from '../../components/NotificationBell';
import Icon from '../../components/Icon';
import Toast from '../../components/Toast';
import GuidedRecords from '../../components/GuidedRecords';
import { useAuth } from '../../context/AuthContext';
import {
  firstName,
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
  const { properties, activity, error, toast, dismissToast } =
    useLandlordDemo();
  useRefreshProperties();
  const name = user?.name?.trim() || user?.email || 'there';
  const units = properties.flatMap(property =>
    property.units.map(unit => ({ property, unit })),
  );
  const needsBaseline = units.find(({ unit }) => !unit.baselineRecordedOn);
  const openUnit = (property: Property, unit: Unit) =>
    navigation.navigate('EditUnit', {
      propertyId: property.id,
      unitId: unit.id,
    });

  const actions: { label: string; detail: string; onPress: () => void }[] = [
    {
      label: 'Schedule inspection',
      detail: 'Remote photo inspection or in-person visit',
      onPress: () => navigation.navigate('ScheduleInspection'),
    },
    {
      label: 'Review inspections',
      detail: 'AI comparisons and findings waiting on you',
      onPress: () => navigation.navigate('AIInspectionReview'),
    },
    {
      label: 'Create Move-In Baseline',
      detail: 'Photograph each area before move-in',
      onPress: () => navigation.navigate('MoveInBaseline'),
    },
    {
      label: 'In-person appointments',
      detail: 'Offer, confirm or cancel visit times',
      onPress: () => navigation.navigate('Appointments'),
    },
    {
      label: 'Maintenance requests',
      detail: 'Repairs your tenants reported',
      onPress: () => navigation.navigate('MaintenanceRequests'),
    },
  ];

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
            <Text style={styles.sectionTitle}>How it works</Text>
            <View style={[styles.card, styles.steps]}>
              {[
                'Add the property and its units',
                'Invite your tenant by email',
                'Record the move-in baseline',
              ].map((step, index) => (
                <View
                  key={step}
                  style={[styles.step, index < 2 && styles.divider]}
                >
                  <View style={styles.stepNumber}>
                    <Text style={styles.stepNumberText}>{index + 1}</Text>
                  </View>
                  <Text style={styles.stepText}>{step}</Text>
                </View>
              ))}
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
                  <View style={styles.flex}>
                    <Text style={styles.propertyName}>{property.street}</Text>
                    <Text style={styles.meta}>
                      {[property.city, plural(property.units.length, 'unit')]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </View>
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
            {needsBaseline && (
              <View style={styles.nextCard}>
                <Text style={styles.nextTitle}>
                  Next: record the move-in baseline
                </Text>
                <Text style={styles.nextBody}>
                  {`Unit ${
                    needsBaseline.unit.name
                  } • Photograph each area before ${
                    needsBaseline.unit.tenant
                      ? firstName(needsBaseline.unit.tenant)
                      : 'your tenant'
                  } moves in. Every inspection is compared against these photos.`}
                </Text>
                <ActionButton
                  title="Record move-in baseline"
                  compact
                  style={styles.nextButton}
                  onPress={() =>
                    navigation.navigate('MoveInTour', {
                      propertyId: needsBaseline.property.id,
                      unitId: needsBaseline.unit.id,
                    })
                  }
                />
              </View>
            )}
          </>
        )}

        <ActionButton
          title="Documents"
          variant="secondary"
          onPress={() =>
            Platform.OS === 'web'
              ? openDocuments('landlord')
              : navigation.navigate('Documents')
          }
        />
        <Text style={styles.sectionTitle}>Manage</Text>
        <View style={[styles.card, styles.actions]}>
          {actions.map((action, index) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              onPress={action.onPress}
              style={({ pressed }) => [
                styles.actionRow,
                index < actions.length - 1 && styles.divider,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.flex}>
                <Text style={styles.actionTitle}>{action.label}</Text>
                <Text style={styles.meta}>{action.detail}</Text>
              </View>
              <Icon name="chevron" size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Inspections</Text>
        <GuidedRecords
          showTitle={false}
          onOpen={inspectionId =>
            navigation.navigate('AIInspectionReview', { inspectionId })
          }
        />

        {activity.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Recent activity</Text>
            {activity.slice(0, 5).map(item => (
              <View key={item.id} style={[styles.card, styles.activity]}>
                <View style={styles.activityIcon}>
                  <Icon
                    name="check"
                    size={16}
                    color={colors.successText}
                    strokeWidth={2.5}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.activityTitle}>{item.title}</Text>
                  <Text style={styles.meta}>{item.detail}</Text>
                </View>
              </View>
            ))}
          </>
        )}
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
  steps: { paddingVertical: 4, paddingHorizontal: 16 },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  stepNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.brandTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: {
    fontSize: 13,
    fontWeight: typography.bold,
    color: colors.brand,
  },
  stepText: { fontSize: 14, color: colors.ink },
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
  nextCard: {
    gap: 4,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.brandSoftBorder,
    backgroundColor: colors.brandSoft,
  },
  nextTitle: {
    fontSize: 14,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  nextBody: { fontSize: 13, lineHeight: 19, color: colors.brandSoftText },
  nextButton: { marginTop: 8 },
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
  activity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  activityIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.successTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTitle: {
    fontSize: 14,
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
