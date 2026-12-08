import {
  isInternalLinkClick,
  navigateWeb,
} from '../../src/navigation/browserLocation.web';
import Professionals from '../../src/maps/Professionals';
import { useNotifications } from '../../src/context/NotificationContext';
import { StyleSheet } from 'react-native';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { authPost } from '../../src/services/api';
import {
  createAssignment,
  getAssignmentOptions,
  guidedNotifications,
  listGuided,
  type GuidedInspection,
  type Step,
  type AssignmentOptions,
} from '../../src/services/guidedInspectionService';
import {
  discardMaintenanceDraft,
  getMaintenance,
  listMaintenance,
  maintenancePhotoUrl,
  updateMaintenanceStatus,
} from '../../src/services/maintenanceService';
import {
  Badge,
  Button,
  Confirm,
  date,
  Feedback,
  label,
  Link,
  LoadState,
  Section,
  Table,
  Title,
  useAction,
  useResource,
} from './ui';
import EvidenceImage from '../../src/components/EvidenceImage.web';

type Role = 'landlord' | 'tenant';
const openInspection = (status: string) =>
  ['assigned', 'draft', 'retake'].includes(status);
const inspectionType = (value: string) =>
  value === 'periodic' ? 'Routine inspection' : `${label(value)} inspection`;
export const inspectionLink = (
  role: Role,
  item: Pick<GuidedInspection, 'id' | 'status'>,
) =>
  role === 'tenant'
    ? `/tenant/inspection/${item.id}`
    : `/landlord/${
        ['submitted', 'reviewed'].includes(item.status)
          ? 'review'
          : 'inspection'
      }/${item.id}`;

function usePages<Item>(
  load: (cursor?: string) => Promise<{ rows: Item[]; next: string | null }>,
) {
  const resource = useResource(load);
  const more = useAction();
  const loadMore = () =>
    more.run(async () => {
      const page = resource.value;
      if (!page?.next) return;
      const extra = await load(page.next);
      resource.setValue({
        rows: [...page.rows, ...extra.rows],
        next: extra.next,
      });
    });
  return { ...resource, loadMore, more };
}

const guidedPage = async (cursor?: string) => {
  const page = await listGuided(cursor);
  return { rows: page.inspections, next: page.next };
};
const maintenancePage = async (cursor?: string) => {
  const page = await listMaintenance(cursor);
  return { rows: page.requests, next: page.next };
};

export function Inspections({
  role,
  review = false,
}: {
  role: Role;
  review?: boolean;
}) {
  const items = usePages(guidedPage);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(review ? 'submitted' : '');
  const rows = (items.value?.rows || []).filter(item => {
    if (review && !['submitted', 'reviewed'].includes(item.status))
      return false;
    if (
      filter === 'open'
        ? !openInspection(item.status)
        : filter && item.status !== filter
    )
      return false;
    return `${item.property} ${item.unit} ${inspectionType(
      item.inspection_type,
    )}`
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  return (
    <>
      <Title
        title={review ? 'AI review' : 'Inspections'}
        description={
          review
            ? 'Review submitted evidence and record the final human decision.'
            : 'Track upcoming, submitted, and completed inspections.'
        }
        actions={
          role === 'landlord' && !review ? (
            <>
              <Link button href="/landlord/inspections/templates">
                Inspection templates
              </Link>
              <Link button href="/landlord/baseline">
                Record move-in baseline
              </Link>
              <Link primary href="/landlord/inspections/schedule">
                Schedule inspection
              </Link>
            </>
          ) : undefined
        }
      />
      <div className="dw-stack">
        <div className="dw-filters">
          <input
            aria-label="Search inspections"
            placeholder="Search property, unit, or inspection type"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          <select
            aria-label="Inspection status"
            value={filter}
            onChange={event => setFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            {!review && <option value="open">Upcoming and in progress</option>}
            <option value="submitted">
              {review ? 'Needs review' : 'Submitted'}
            </option>
            <option value="reviewed">Completed</option>
          </select>
          {!review && (
            <Link button href={`/${role}/appointments`}>
              In-person visits
            </Link>
          )}
        </div>
        <LoadState {...items} />
        {items.value && (
          <Table
            headers={
              review
                ? [
                    'Inspection',
                    'Property and unit',
                    'Submitted',
                    'Findings',
                    'Status',
                    'Actions',
                  ]
                : [
                    'Inspection',
                    'Property and unit',
                    'Due',
                    'Photos',
                    'Status',
                    'Actions',
                  ]
            }
            empty={!rows.length ? 'No matching inspections.' : undefined}
          >
            {rows.map(item => (
              <tr key={item.id}>
                <td>
                  <strong>{inspectionType(item.inspection_type)}</strong>
                </td>
                <td>
                  {item.property}
                  <br />
                  <small>{item.unit}</small>
                </td>
                <td>{date(review ? item.submitted_at : item.due_at)}</td>
                <td>
                  {review
                    ? item.finding_count ?? '—'
                    : `${item.progress} / ${item.required}`}
                </td>
                <td>
                  <Badge
                    value={
                      review && item.status === 'submitted'
                        ? 'needs review'
                        : item.overdue
                        ? 'overdue'
                        : item.status
                    }
                  />
                </td>
                <td>
                  <Link href={inspectionLink(role, item)}>
                    {review ? 'Open review' : 'View inspection'}
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <Feedback error={items.more.error} />
        {items.value?.next && (
          <div>
            <Button onClick={items.loadMore} disabled={items.more.busy}>
              Load more
            </Button>
          </div>
        )}
      </div>
    </>
  );
}

export function Schedule() {
  const resource = useResource(getAssignmentOptions);
  return (
    <>
      <Title
        title="Schedule inspection"
        description="Choose a unit, an assigned tenant, and the photo requirements."
        actions={
          <Link button href="/landlord/inspections">
            Cancel
          </Link>
        }
      />
      <LoadState {...resource} />
      {resource.value && <AssignmentForm options={resource.value} />}
    </>
  );
}

function AssignmentForm({ options }: { options: AssignmentOptions }) {
  const action = useAction();
  const key = useRef(crypto.randomUUID());
  const [unitId, setUnit] = useState(
    () => new URLSearchParams(window.location.search).get('unit') || '',
  );
  const [tenantId, setTenant] = useState('');
  const [templateId, setTemplate] = useState('');
  const [type, setType] = useState('periodic');
  const [when, setWhen] = useState('');
  const [confirm, setConfirm] = useState(false);
  const unit = options.units.find(item => item.id === unitId);
  const tenant = unit?.tenants.find(item => item.id === tenantId);
  const template = options.templates.find(item => item.id === templateId);
  const due = new Date(when);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (
      !tenant ||
      !template ||
      !when ||
      !Number.isFinite(due.valueOf()) ||
      due <= new Date()
    ) {
      action.run(async () => {
        throw new Error(
          'Choose an assigned tenant, a template, and a future date.',
        );
      });
      return;
    }
    setConfirm(true);
  };
  return (
    <div className="dw-columns">
      <form className="dw-form" onSubmit={submit}>
        <label>
          Rental unit
          <select
            required
            value={unitId}
            onChange={event => {
              setUnit(event.target.value);
              setTenant('');
            }}
          >
            <option value="">Select a unit</option>
            {options.units.map(item => (
              <option value={item.id} key={item.id}>
                {item.property} · {item.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tenant
          <select
            required
            value={tenantId}
            onChange={event => setTenant(event.target.value)}
          >
            <option value="">
              {unit?.tenants.length
                ? 'Select the assigned tenant'
                : 'No tenant assigned'}
            </option>
            {unit?.tenants.map(item => (
              <option value={item.id} key={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <div className="dw-halves">
          <label>
            Inspection type
            <select
              value={type}
              onChange={event => setType(event.target.value)}
            >
              {['periodic', 'move-in', 'move-out', 'follow-up'].map(item => (
                <option value={item} key={item}>
                  {inspectionType(item)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Due date and time
            <input
              type="datetime-local"
              required
              value={when}
              onChange={event => setWhen(event.target.value)}
            />
          </label>
        </div>
        <label>
          Inspection template
          <select
            required
            value={templateId}
            onChange={event => setTemplate(event.target.value)}
          >
            <option value="">Select a template</option>
            {options.templates.map(item => (
              <option value={item.id} key={item.id}>
                {item.name} · v{item.version}
              </option>
            ))}
          </select>
        </label>
        <Feedback error={action.error} />
        <div className="dw-actions">
          <Button primary type="submit" disabled={action.busy}>
            Review assignment
          </Button>
          <Link button href="/landlord/inspections/templates">
            Manage templates
          </Link>
        </div>
      </form>
      <aside className="dw-panel">
        <h2>Photo requirements</h2>
        {template ? (
          <ul>
            {template.steps.map(step => (
              <li key={step.id}>
                {step.room} · {step.count}{' '}
                {step.count === 1 ? 'photo' : 'photos'}
              </li>
            ))}
          </ul>
        ) : (
          <p>Choose a template to see the areas and photo counts.</p>
        )}
        {unit?.baseline_template_id &&
          templateId &&
          templateId !== unit.baseline_template_id && (
            <p>
              The selected template differs from the active baseline. AI
              matching may be unavailable.
            </p>
          )}
      </aside>
      {confirm && (
        <Confirm
          title="Assign inspection?"
          message={`${tenant?.label} · ${
            unit?.label
          } · ${due.toLocaleString()}`}
          action="Schedule inspection"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            action.run(async () => {
              const inspection = await createAssignment({
                unit_id: unitId,
                tenant_id: tenantId,
                template_id: templateId,
                inspection_type: type,
                due_at: due.toISOString(),
                idempotency_key: key.current,
              });
              navigateWeb(inspectionLink('landlord', inspection));
            });
          }}
        />
      )}
    </div>
  );
}

export function Templates() {
  const resource = useResource(getAssignmentOptions);
  const [id, setId] = useState('');
  const selected = resource.value?.templates.find(
    template => template.id === id,
  );
  return (
    <>
      <Title
        title="Inspection templates"
        description="Define the areas and photo requirements for future inspections."
        actions={
          <Button onClick={() => setId('')} disabled={!id}>
            New template
          </Button>
        }
      />
      <LoadState {...resource} />
      {resource.value && (
        <div className="dw-template-layout">
          <aside className="dw-panel dw-stack-tight">
            <h2>Your templates</h2>
            {resource.value.templates.map(template => (
              <button
                key={template.id}
                className="dw-template"
                type="button"
                aria-pressed={id === template.id}
                onClick={() => setId(template.id)}
              >
                <strong>{template.name}</strong>
                <small>
                  {template.steps.length} areas · version {template.version}
                </small>
              </button>
            ))}
            {!resource.value.templates.length && <p>No templates saved yet.</p>}
          </aside>
          <TemplateForm
            key={selected?.id || 'new'}
            template={selected}
            defaults={resource.value.default_steps}
            onSaved={next => {
              setId(next);
              resource.refresh();
            }}
          />
        </div>
      )}
    </>
  );
}

function TemplateForm({
  template,
  defaults,
  onSaved,
}: {
  template?: AssignmentOptions['templates'][number];
  defaults: Step[];
  onSaved: (id: string) => void;
}) {
  const [steps, setSteps] = useState(template?.steps || defaults);
  const [name, setName] = useState(template?.name || '');
  const [remove, setRemove] = useState<Step>();
  const action = useAction();
  const disabled = template?.editable === false;
  const count = steps.reduce((total, step) => total + step.count, 0);
  const change = (id: string, values: Partial<Step>) =>
    setSteps(previous =>
      previous.map(step => (step.id === id ? { ...step, ...values } : step)),
    );
  const save = (event: FormEvent) => {
    event.preventDefault();
    action.run(async () => {
      if (count < 5 || count > 20 || !steps.length)
        throw new Error('A template must require 5–20 photos in total.');
      if (
        new Set(steps.map(step => step.room.trim().toLowerCase())).size !==
        steps.length
      )
        throw new Error('Use distinct names for the inspection areas.');
      const next = await authPost<{ id: string }>(
        `/guided-inspections/templates/${template ? `${template.id}/` : ''}`,
        { name, steps, version: template?.version },
      );
      onSaved(next.id);
    });
  };
  return (
    <form className="dw-form" onSubmit={save}>
      <h2>{template?.name || 'New template'}</h2>
      <label>
        Template name
        <input
          required
          maxLength={100}
          value={name}
          readOnly={disabled}
          onChange={event => setName(event.target.value)}
        />
      </label>
      {template && (
        <p className="dw-muted">
          {disabled
            ? 'This baseline template belongs to another manager.'
            : 'Use a new name to save a revised version. Existing inspections and baselines keep their original template.'}
        </p>
      )}
      <Section
        title="Inspection areas"
        actions={
          !disabled && (
            <Button
              disabled={steps.length >= 20}
              onClick={() =>
                setSteps(previous => [
                  ...previous,
                  {
                    id: crypto.randomUUID(),
                    room: '',
                    instructions: '',
                    count: 1,
                  },
                ])
              }
            >
              Add area
            </Button>
          )
        }
      >
        <Table headers={['Area', 'Instructions', 'Required photos', 'Actions']}>
          {steps.map((step, index) => (
            <tr key={step.id}>
              <td>
                <input
                  aria-label={`Area ${index + 1}`}
                  required
                  maxLength={100}
                  value={step.room}
                  readOnly={disabled}
                  onChange={event =>
                    change(step.id, { room: event.target.value })
                  }
                />
              </td>
              <td>
                <input
                  aria-label={`Instructions for area ${index + 1}`}
                  required
                  maxLength={500}
                  value={step.instructions}
                  readOnly={disabled}
                  onChange={event =>
                    change(step.id, { instructions: event.target.value })
                  }
                />
              </td>
              <td>
                <input
                  aria-label={`Photos for area ${index + 1}`}
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={step.count || ''}
                  readOnly={disabled}
                  onChange={event =>
                    change(step.id, { count: Number(event.target.value) })
                  }
                />
              </td>
              <td>
                {!disabled && (
                  <Button
                    danger
                    disabled={steps.length <= 1}
                    onClick={() => setRemove(step)}
                  >
                    Remove
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
      <small>
        {steps.length} areas · {count} required photos
      </small>
      <Feedback error={action.error} />
      {!disabled && (
        <div>
          <Button primary type="submit" disabled={action.busy}>
            {template ? 'Save revised template' : 'Save template'}
          </Button>
        </div>
      )}
      {remove && (
        <Confirm
          title="Remove this inspection area?"
          message="This affects only the template you are editing."
          action="Remove area"
          danger
          onCancel={() => setRemove(undefined)}
          onConfirm={() => {
            setSteps(steps.filter(step => step.id !== remove.id));
            setRemove(undefined);
          }}
        />
      )}
    </form>
  );
}

export function Maintenance({ role }: { role: Role }) {
  const items = usePages(maintenancePage);
  const discard = useAction();
  const [discarding, setDiscarding] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [urgency, setUrgency] = useState('');
  const rows = (items.value?.rows || []).filter(
    item =>
      (!filter || filter === item.status) &&
      (!urgency || urgency === item.urgency) &&
      `${item.property} ${item.unit} ${item.area} ${item.description}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <Title
        title="Maintenance"
        description="Review repair requests, evidence, and status updates."
        actions={
          role === 'tenant' && (
            <Link primary href="/tenant/maintenance/new">
              Report maintenance
            </Link>
          )
        }
      />
      <div className="dw-stack">
        <div className="dw-filters">
          <input
            aria-label="Search maintenance"
            placeholder="Search requests"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          <select
            aria-label="Maintenance status"
            value={filter}
            onChange={event => setFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            {(role === 'tenant' ? ['draft'] : [])
              .concat(['submitted', 'in-review', 'in-progress', 'resolved'])
              .map(item => (
                <option key={item} value={item}>
                  {label(item)}
                </option>
              ))}
          </select>
          <select
            aria-label="Urgency"
            value={urgency}
            onChange={event => setUrgency(event.target.value)}
          >
            <option value="">All urgency levels</option>
            <option value="urgent">Urgent</option>
            <option value="normal">Normal</option>
          </select>
        </div>
        <LoadState {...items} />
        <Feedback error={discard.error} notice={discard.notice} />
        {items.value && (
          <Table
            headers={[
              'Issue',
              'Property and unit',
              'Reported',
              'Urgency',
              'Status',
              'Actions',
            ]}
            empty={!rows.length ? 'No matching requests.' : undefined}
          >
            {rows.map(item => (
              <tr key={item.id}>
                <td>
                  <strong>{item.area}</strong>
                </td>
                <td>
                  {item.property} · {item.unit}
                </td>
                <td>{date(item.submitted_at || item.created_at)}</td>
                <td>
                  <Badge value={item.urgency} />
                </td>
                <td>
                  <Badge value={item.status} />
                </td>
                <td>
                  <Link
                    href={
                      item.status === 'draft'
                        ? `/tenant/maintenance/new?draftId=${item.id}`
                        : `/${role}/maintenance/${item.id}`
                    }
                  >
                    {item.status === 'draft'
                      ? 'Continue draft'
                      : 'View request'}
                  </Link>
                  {role === 'tenant' && item.status === 'draft' && (
                    <>
                      {' · '}
                      <Button
                        danger
                        disabled={discard.busy}
                        onClick={() => setDiscarding(item.id)}
                      >
                        Discard
                      </Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        <Feedback error={items.more.error} />
        {items.value?.next && (
          <div>
            <Button onClick={items.loadMore} disabled={items.more.busy}>
              Load more
            </Button>
          </div>
        )}
      </div>
      {discarding && (
        <Confirm
          title="Discard this draft?"
          message="The request and its photos won't be sent to your landlord."
          action="Discard draft"
          danger
          onCancel={() => setDiscarding(undefined)}
          onConfirm={() => {
            const id = discarding;
            setDiscarding(undefined);
            discard.run(async () => {
              await discardMaintenanceDraft(id);
              items.refresh();
            }, 'Draft discarded.');
          }}
        />
      )}
    </>
  );
}

const nextStatus: Record<string, string> = {
  submitted: 'in-review',
  'in-review': 'in-progress',
  'in-progress': 'resolved',
};
export function MaintenanceDetail({
  role,
  id,
  initialTab = 'Request details',
}: {
  role: Role;
  id: string;
  initialTab?: string;
}) {
  const [tab, setTab] = useState(
    role === 'landlord' ? initialTab : 'Request details',
  );
  const resource = useResource(useCallback(() => getMaintenance(id), [id]));
  const action = useAction();
  const item = resource.value;
  return (
    <div
      className={
        tab === 'Find professionals' ? 'dw-stack dw-map-page' : undefined
      }
    >
      <Title
        title={item?.area || 'Maintenance request'}
        description={item && `${item.property} · ${item.unit}`}
        actions={
          <Link button href={`/${role}/maintenance`}>
            Back to requests
          </Link>
        }
      />
      <LoadState {...resource} />
      {item && role === 'landlord' && (
        <div className="dw-actions" aria-label="Maintenance request sections">
          {['Request details', 'Find professionals'].map(t => (
            <Button
              key={t}
              aria-pressed={tab === t}
              primary={tab === t}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ))}
        </div>
      )}
      {item && role === 'landlord' && tab === 'Find professionals' && (
        <Professionals
          key={id}
          id={id}
          desktop
          onConfirmAddress={() =>
            navigateWeb('/landlord/properties')
          }
        />
      )}
      {item && (role !== 'landlord' || tab === 'Request details') && (
        <div className="dw-columns">
          <div className="dw-stack">
            <Section title="Request details">
              <p>{item.description}</p>
              {item.tenant && <p>Tenant · {item.tenant}</p>}
            </Section>
            <Section title="Submitted photos">
              <div className="dw-photo-grid">
                {item.photos
                  .filter(photo => photo.state === 'ready' && photo.available)
                  .map((photo, index) => (
                    <EvidenceImage
                      key={photo.id}
                      accessibilityLabel={`Maintenance photo ${index + 1}`}
                      style={maintenanceStyles.photo}
                      source={{ uri: maintenancePhotoUrl(item.id, photo.id) }}
                    />
                  ))}
              </div>
              {!item.photos.some(photo => photo.available) && (
                <p>No photos are available.</p>
              )}
            </Section>
          </div>
          <aside className="dw-panel dw-stack-tight">
            <h2>Status</h2>
            {item.submitted_at && <p>Reported {date(item.submitted_at)}</p>}
            {item.comparison_limitation && <p>{item.comparison_limitation}</p>}
            <div className="dw-actions">
              <Badge value={item.status} />
              <Badge value={item.urgency} />
            </div>
            {role === 'landlord' && nextStatus[item.status] && (
              <Button
                primary
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    resource.setValue(
                      await updateMaintenanceStatus(
                        item.id,
                        nextStatus[item.status],
                      ),
                    );
                  }, 'Request updated.')
                }
              >
                {item.status === 'resolved'
                  ? 'Resolved'
                  : `Move to ${label(nextStatus[item.status]).toLowerCase()}`}
              </Button>
            )}
            <Feedback error={action.error} notice={action.notice} />
          </aside>
        </div>
      )}
    </div>
  );
}

export function Notifications({ role }: { role: Role }) {
  const resource = useResource(guidedNotifications);
  const action = useAction();
  const { unread: unreadCount, markRead, refresh } = useNotifications();
  useEffect(() => {
    refresh();
  }, [refresh]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const all = resource.value?.notifications || [];
  const records = all.filter(item => !unreadOnly || !item.read);
  const selected = records.find(item => item.id === selectedId) || records[0];

  async function mark(id: string) {
    await markRead(id);
    resource.setValue(
      current =>
        current && {
          ...current,
          notifications: current.notifications.map(item =>
            item.id === id ? { ...item, read: true } : item,
          ),
        },
    );
  }

  return (
    <>
      <Title
        title="Notifications"
        description="Updates about your inspections and maintenance requests."
      />
      <div className="dw-notification-filters dw-actions">
        <Button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>
          All updates
        </Button>
        <Button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>
          Unread{unreadCount ? ` (${unreadCount})` : ''}
        </Button>
      </div>
      <Feedback error={action.error} />
      <LoadState {...resource} />
      {resource.value && !resource.error && (
        <div className="dw-notification-layout">
          {records.length ? (
            <ul className="dw-notification-list" aria-label="Updates">
              {records.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={item.id === selected?.id}
                    disabled={action.busy}
                    onClick={() => {
                      setSelectedId(item.id);
                      if (!item.read) action.run(() => mark(item.id));
                    }}
                  >
                    <span>{item.message}</span>
                    <small>
                      {date(item.created_at)}{' '}
                      <Badge value={item.read ? 'read' : 'unread'} />
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dw-empty">No notifications to show.</p>
          )}
          <aside
            className="dw-panel dw-notification-detail"
            aria-label="Update details"
          >
            {selected && (
              <>
                <h2>
                  {selected.maintenance_request_id
                    ? 'Maintenance update'
                    : selected.inspection_id
                    ? 'Inspection update'
                    : 'Update'}
                </h2>
                <p>{selected.message}</p>
                <p>
                  <Badge value={selected.read ? 'read' : 'unread'} />{' '}
                  {date(selected.created_at)}
                </p>
                <div className="dw-actions">
                  {(selected.maintenance_request_id ||
                    selected.inspection_id) && (
                    <Link
                      primary
                      onClick={event => {
                        if (selected.read) return;
                        if (!isInternalLinkClick(event)) return;
                        event.preventDefault();
                        const href = event.currentTarget.href;
                        action.run(async () => {
                          await mark(selected.id);
                          navigateWeb(href);
                        });
                      }}
                      href={
                        selected.maintenance_request_id
                          ? `/${role}/maintenance/${selected.maintenance_request_id}`
                          : `/${role}/${
                              role === 'landlord' ? 'review' : 'inspection'
                            }/${selected.inspection_id}`
                      }
                    >
                      Open record
                    </Link>
                  )}
                  {!selected.read && (
                    <Button
                      disabled={action.busy}
                      onClick={() => action.run(() => mark(selected.id))}
                    >
                      Mark as read
                    </Button>
                  )}
                </div>
              </>
            )}
            <div className="dw-notification-settings">
              <h3>Manage notifications</h3>
              <Link button href={`/${role}/settings/notifications`}>
                Notification settings
              </Link>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

const maintenanceStyles = StyleSheet.create({ photo: { height: 185 } });
