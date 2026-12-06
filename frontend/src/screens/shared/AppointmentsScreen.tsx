import DateField from '../../components/DateField';
import { formatLocalDate } from '../../utils/landlordValidation';
import { themedStyles, useColors, useLayout } from '../../theme/ThemeProvider';
import StateCard from '../../components/StateCard';
import StatusBadge from '../../components/StatusBadge';
import { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, Text, View, StyleSheet } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import ScreenContainer from '../../components/ScreenContainer';
import ScreenTitle from '../../components/ScreenTitle';
import ActionButton from '../../components/ActionButton';
import Field from '../../components/Field';
import Icon from '../../components/Icon';
import { ChoiceList } from '../../components/ChoiceList';
import { typography } from '../../theme/typography';
import { useAuth } from '../../context/AuthContext';
import {
  appointmentAction,
  listAppointments,
  offerAppointment,
  type Appointment,
} from '../../services/leaseService';
import {
  getAssignmentOptions,
  type AssignmentOptions,
} from '../../services/guidedInspectionService';
export default function AppointmentsScreen() {
  const styles = useStyles();
  const layout = useLayout();
  const colors = useColors();
  const navigation = useNavigation();
  const { user } = useAuth();
  const landlord = user?.role === 'landlord';
  const offerKey = useRef(
    `appointment_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  );
  const [records, setRecords] = useState<Appointment[]>([]);
  const [options, setOptions] = useState<AssignmentOptions>();
  const [unit, setUnit] = useState('');
  const [tenant, setTenant] = useState('');
  const [zone, setZone] = useState('America/New_York');
  const [dates, setDates] = useState<string[]>([]);
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const today = formatLocalDate(new Date());
  const candidate =
    day && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? day + 'T' + time : '';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const refresh = useCallback(async () => {
    try {
      setRecords((await listAppointments()).appointments);
      if (landlord) setOptions(await getAssignmentOptions());
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [landlord]);
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      offerKey.current = `appointment_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2)}`;
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScreenContainer style={styles.content}>
      <ScreenTitle
        title="In-person appointments"
        subtitle="Remote photo inspections remain available separately."
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh appointments"
            disabled={busy}
            onPress={refresh}
            hitSlop={8}
          >
            <Text style={[styles.link, busy && styles.dim]}>Refresh</Text>
          </Pressable>
        }
      />
      {!!error && (
        <Text style={layout.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {landlord && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Offer appointment times</Text>
          <Text style={styles.meta}>
            To reschedule, cancel the old appointment and offer new times.
            Previous offers and responses stay in history.
          </Text>
          {!!options?.units.length && (
            <>
              <Text style={styles.label}>Unit</Text>
              <ChoiceList
                options={options.units.map(u => ({
                  key: u.id,
                  label: `${u.property} · ${u.label}`,
                }))}
                selected={unit}
                onSelect={id => {
                  setUnit(id);
                  setTenant('');
                }}
              />
            </>
          )}
          {!!options?.units.find(u => u.id === unit)?.tenants.length && (
            <>
              <Text style={styles.label}>Tenant</Text>
              <ChoiceList
                options={options.units
                  .find(u => u.id === unit)!
                  .tenants.map(t => ({ key: t.id, label: t.label }))}
                selected={tenant}
                onSelect={setTenant}
              />
            </>
          )}
          <Field
            label="Time zone"
            value={zone}
            onChangeText={setZone}
            autoCapitalize="none"
          />
          <DateField
            label="Offered date"
            value={day}
            minimum={today}
            onChangeText={setDay}
          />
          <Field
            label="Offered time (24-hour)"
            placeholder="14:00"
            value={time}
            onChangeText={setTime}
          />
          <ActionButton
            title="Add offered time"
            variant="secondary"
            disabled={
              busy ||
              !candidate ||
              dates.length >= 10 ||
              dates.includes(candidate)
            }
            onPress={() => {
              setDates([...dates, candidate]);
              setTime('');
            }}
          />
          {dates.map(slot => (
            <ActionButton
              key={slot}
              title={`Remove ${slot.replace('T', ' ')}`}
              variant="link"
              onPress={() => setDates(dates.filter(value => value !== slot))}
            />
          ))}
          <ActionButton
            title="Save offered times"
            disabled={busy || !unit || !tenant || !dates.length}
            onPress={() =>
              run(() =>
                offerAppointment({
                  idempotency_key: offerKey.current,
                  unit_id: unit,
                  tenant_id: tenant,
                  timezone: zone,
                  slots: dates,
                }).then(() => setDates([])),
              )
            }
          />
        </View>
      )}
      {loading && Platform.OS === 'web' && (
        <StateCard title="Loading appointments…" loading />
      )}
      {!records.length && !error && (!loading || Platform.OS !== 'web') && (
        <StateCard
          title="No appointments scheduled."
          message={
            landlord
              ? 'Choose a unit and offer times to arrange an in-person visit.'
              : 'Your landlord’s appointment offers will appear here. Remote photo inspections are available separately.'
          }
        />
      )}
      {records.map(a => {
        const open = a.status !== 'cancelled' && a.status !== 'confirmed';
        return (
          <View key={a.id} style={styles.card}>
            <View style={styles.head}>
              <Text style={styles.cardTitle}>Appointment</Text>
              <StatusBadge status={a.status} />
            </View>
            <Text style={styles.meta}>Time zone: {a.timezone}</Text>
            <View
              testID={
                Platform.OS === 'web' ? 'web-appointment-slots' : undefined
              }
              style={styles.slots}
            >
              {a.slots.map(s => {
                const when = new Date(s.at).toLocaleString(undefined, {
                  timeZone: a.timezone,
                });
                const confirmed = a.status === 'confirmed' && a.confirmed_slot === s.id;
                const expired = Date.parse(s.at) <= Date.now();
                const picked = (selected[a.id] || a.tenant_slots).includes(
                  s.id,
                );
                const tenantCan = a.tenant_slots.includes(s.id);
                if (!landlord && open)
                  return (
                    <Pressable
                      key={s.id}
                      accessibilityRole="checkbox"
                      accessibilityLabel={`${
                        picked ? '✓ ' : ''
                      }Available at ${when}`}
                      accessibilityState={{
                        checked: picked,
                        disabled: busy || expired,
                      }}
                      disabled={busy || expired}
                      onPress={() =>
                        setSelected(old => ({
                          ...old,
                          [a.id]: (old[a.id] || a.tenant_slots).includes(s.id)
                            ? (old[a.id] || a.tenant_slots).filter(
                                v => v !== s.id,
                              )
                            : [...(old[a.id] || a.tenant_slots), s.id],
                        }))
                      }
                      style={({ pressed }) => [
                        styles.slot,
                        picked && styles.slotOn,
                        pressed && styles.dim,
                      ]}
                    >
                      <View style={[styles.box, picked && styles.boxOn]}>
                        {picked && (
                          <Icon name="check" size={14} color={colors.white} />
                        )}
                      </View>
                      <Text style={styles.slotText}>
                        {when}
                        {expired ? ' · Expired' : ''}
                      </Text>
                    </Pressable>
                  );
                return (
                  <View
                    key={s.id}
                    style={[styles.slot, confirmed && styles.slotOn]}
                  >
                    <View style={styles.slotBody}>
                      <Text style={styles.slotText}>
                        {when}
                        {confirmed ? ' · Confirmed' : ''}
                      </Text>
                      {landlord && open && (
                        <Text
                          style={[
                            styles.small,
                            tenantCan ? styles.can : styles.cant,
                          ]}
                        >
                          {tenantCan ? 'Tenant can' : 'No answer yet'}
                        </Text>
                      )}
                    </View>
                    {landlord && open && tenantCan && !expired && (
                      <ActionButton
                        compact
                        title="Confirm this time"
                        disabled={busy}
                        onPress={() =>
                          run(() =>
                            appointmentAction(a, {
                              action: 'confirm',
                              slot_id: s.id,
                            }),
                          )
                        }
                      />
                    )}
                  </View>
                );
              })}
            </View>
            {!landlord && ['offered', 'responded'].includes(a.status) && (
              <>
                <Text style={styles.meta}>
                  {(selected[a.id] || []).length} time
                  {(selected[a.id] || []).length === 1 ? '' : 's'} selected
                </Text>
                <ActionButton
                  title="Send availability"
                  disabled={
                    busy ||
                    !a.slots.some(slot => Date.parse(slot.at) > Date.now())
                  }
                  onPress={() =>
                    run(() =>
                      appointmentAction(a, {
                        action: 'respond',
                        slot_ids: (selected[a.id] || a.tenant_slots).filter(
                          id =>
                            a.slots.some(
                              slot =>
                                slot.id === id &&
                                Date.parse(slot.at) > Date.now(),
                            ),
                        ),
                      }),
                    )
                  }
                />
              </>
            )}
            {landlord && a.status !== 'cancelled' && (
              <ActionButton
                title="Cancel appointment"
                variant="dangerOutline"
                disabled={busy}
                onPress={() =>
                  run(() => appointmentAction(a, { action: 'cancel' }))
                }
              />
            )}
            {!!a.history.length && (
              <Text style={styles.history}>
                {a.history
                  .map(h => `${h.action} · ${new Date(h.at).toLocaleString()}`)
                  .join('\n')}
              </Text>
            )}
          </View>
        );
      })}
    </ScreenContainer>
  );
}
const useStyles = themedStyles((colors) => StyleSheet.create({
  content: { gap: 16 },
  link: { fontSize: 14, fontWeight: typography.semibold, color: colors.brand },
  dim: { opacity: 0.6 },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  label: { fontSize: 13, fontWeight: typography.semibold, color: colors.muted },
  meta: { fontSize: 13, lineHeight: 19, color: colors.muted },
  slots: { gap: 10 },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.white,
  },
  slotOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  slotBody: { flex: 1, minWidth: 0, gap: 2 },
  slotText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: typography.medium,
    color: colors.ink,
  },
  small: { fontSize: 12, fontWeight: typography.semibold },
  can: { color: colors.successText },
  cant: { color: colors.muted },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { borderColor: colors.brand, backgroundColor: colors.brand },
  history: { fontSize: 12, lineHeight: 18, color: colors.muted },
}));
