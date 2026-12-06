import { useRef, useState } from 'react';
import {
  appointmentAction,
  listAppointments,
  offerAppointment,
} from '../../src/services/leaseService';
import { getAssignmentOptions } from '../../src/services/guidedInspectionService';
import {
  Badge,
  Button,
  Feedback,
  Link,
  LoadState,
  Section,
  Title,
  useAction,
  useResource,
} from './ui';

const loadOptions = async () => (await getAssignmentOptions()).units;
const actions: Record<string, string> = {
  offered: 'Times offered',
  respond: 'Availability sent',
  confirm: 'Appointment confirmed',
  cancel: 'Appointment cancelled',
};
export default function Appointments({
  role,
}: {
  role: 'landlord' | 'tenant';
}) {
  const records = useResource(listAppointments);
  const action = useAction();
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  return (
    <div className="dw-stack">
      <Title
        title="In-person appointments"
        actions={
          <Link button href={`/${role}/inspections`}>
            Back to inspections
          </Link>
        }
      />
      {role === 'landlord' && <AppointmentOffer refresh={records.refresh} />}
      <LoadState {...records} />
      <Feedback error={action.error} />
      {records.value?.appointments.length === 0 && (
        <p className="dw-empty">No appointments scheduled.</p>
      )}
      {records.value?.appointments.map(appointment => {
        const upcoming = appointment.slots.filter(
          slot => Date.parse(slot.at) > Date.now(),
        );
        const selected = choices[appointment.id] || appointment.tenant_slots;
        const respond =
          role === 'tenant' &&
          ['offered', 'responded'].includes(appointment.status);
        const update = (payload: object) =>
          action.run(async () => {
            await appointmentAction(appointment, payload);
            await records.refresh();
          });
        return (
          <Section
            key={appointment.id}
            title={`${appointment.property || 'Rental'} · ${
              appointment.unit || 'Unit'
            }`}
          >
            <div className="dw-stack-tight">
              <div className="dw-actions">
                <Badge value={appointment.status} />
                <small>{appointment.timezone}</small>
              </div>
              {appointment.slots.map(slot => {
                const expired = !upcoming.includes(slot);
                const display = new Date(slot.at).toLocaleString(undefined, {
                  timeZone: appointment.timezone,
                });
                return (
                  <div className="dw-actions" key={slot.id}>
                    {respond ? (
                      <label>
                        <input
                          type="checkbox"
                          checked={selected.includes(slot.id)}
                          disabled={action.busy || expired}
                          onChange={event =>
                            setChoices({
                              ...choices,
                              [appointment.id]: event.target.checked
                                ? [...selected, slot.id]
                                : selected.filter(id => id !== slot.id),
                            })
                          }
                        />
                        {display}
                      </label>
                    ) : (
                      <span>{display}</span>
                    )}
                    {appointment.status === 'confirmed' && appointment.confirmed_slot === slot.id ? (
                      <strong>Confirmed</strong>
                    ) : (
                      expired && <small>Expired</small>
                    )}
                    {role === 'landlord' &&
                      appointment.status === 'responded' &&
                      appointment.tenant_slots.includes(slot.id) &&
                      !expired && (
                        <Button
                          disabled={action.busy}
                          onClick={() =>
                            update({ action: 'confirm', slot_id: slot.id })
                          }
                        >
                          Confirm this time
                        </Button>
                      )}
                  </div>
                );
              })}
              {respond && (
                <Button
                  primary
                  disabled={action.busy || !upcoming.length}
                  onClick={() =>
                    update({
                      action: 'respond',
                      slot_ids: selected.filter(id =>
                        upcoming.some(slot => slot.id === id),
                      ),
                    })
                  }
                >
                  Send availability
                </Button>
              )}
              {role === 'landlord' && appointment.status !== 'cancelled' && (
                <Button
                  disabled={action.busy}
                  onClick={() => update({ action: 'cancel' })}
                >
                  Cancel appointment
                </Button>
              )}
              {appointment.history.map((event, index) => (
                <small key={index}>
                  {actions[event.action] || event.action} ·{' '}
                  {new Date(event.at).toLocaleString(undefined, {
                    timeZone: appointment.timezone,
                  })}
                </small>
              ))}
            </div>
          </Section>
        );
      })}
    </div>
  );
}

function AppointmentOffer({ refresh }: { refresh: () => void }) {
  const units = useResource(loadOptions);
  const action = useAction();
  const [unit, setUnit] = useState('');
  const [tenant, setTenant] = useState('');
  const [zone, setZone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York',
  );
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [slots, setSlots] = useState<string[]>([]);
  const key = useRef(crypto.randomUUID());
  const candidate = day && time ? day + 'T' + time : '';
  return (
    <Section title="Offer appointment times">
      <LoadState {...units} />
      <div className="dw-stack-tight">
        <p>
          To reschedule, cancel the previous appointment and offer new times.
        </p>
        <label className="dw-field">
          Unit
          <select
            value={unit}
            onChange={event => {
              setUnit(event.target.value);
              setTenant('');
            }}
          >
            <option value="">Choose a unit</option>
            {units.value?.map(item => (
              <option value={item.id} key={item.id}>
                {item.property} · {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="dw-field">
          Tenant
          <select
            value={tenant}
            onChange={event => setTenant(event.target.value)}
          >
            <option value="">Choose a tenant</option>
            {units.value
              ?.find(item => item.id === unit)
              ?.tenants.map(item => (
                <option value={item.id} key={item.id}>
                  {item.label}
                </option>
              ))}
          </select>
        </label>
        <label className="dw-field">
          Time zone
          <input value={zone} onChange={event => setZone(event.target.value)} />
        </label>
        <div className="dw-actions">
          <label className="dw-field">
            Date
            <input
              type="date"
              value={day}
              onChange={event => setDay(event.target.value)}
            />
          </label>
          <label className="dw-field">
            Time
            <input
              type="time"
              value={time}
              onChange={event => setTime(event.target.value)}
            />
          </label>
          <Button
            disabled={
              action.busy ||
              !candidate ||
              slots.includes(candidate) ||
              slots.length >= 10
            }
            onClick={() => {
              setSlots([...slots, candidate]);
              setTime('');
            }}
          >
            Add time
          </Button>
        </div>
        {slots.map(slot => (
          <div key={slot} className="dw-actions">
            <span>{slot.replace('T', ' ')}</span>
            <Button
              disabled={action.busy}
              onClick={() => setSlots(slots.filter(value => value !== slot))}
            >
              Remove
            </Button>
          </div>
        ))}
        <Button
          primary
          disabled={action.busy || !unit || !tenant || !slots.length}
          onClick={() =>
            action.run(async () => {
              await offerAppointment({
                unit_id: unit,
                tenant_id: tenant,
                timezone: zone,
                slots,
                idempotency_key: key.current,
              });
              key.current = crypto.randomUUID();
              setSlots([]);
              refresh();
            })
          }
        >
          Save offered times
        </Button>
        <Feedback error={action.error} />
      </div>
    </Section>
  );
}
