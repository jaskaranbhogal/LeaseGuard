import {
  listGuided,
  guidedNotifications,
} from '../../src/services/guidedInspectionService';
import { listMaintenance } from '../../src/services/maintenanceService';
import { landlordApi, tenantApi } from '../../src/services/leaseService';
import { listDocuments } from './documents';
import type { Property } from '../../src/types/housing';
import {
  Badge,
  date,
  label,
  Link,
  LoadState,
  Section,
  Table,
  Title,
  useResource,
} from './ui';

const loadLandlord = () =>
  Promise.all([landlordApi.state(), listGuided(), listMaintenance()]);
const loadTenant = () =>
  Promise.all([
    tenantApi.state(),
    listGuided(),
    listMaintenance(),
    guidedNotifications(),
  ]);
const loadSharedDocuments = () => listDocuments();
const editable = (status: string) =>
  ['assigned', 'draft', 'retake'].includes(status);
export const tenancyPath = (propertyId: string, unitId?: string) =>
  '/landlord/properties/' + propertyId + (unitId ? '/units/' + unitId : '');

export function PropertyTable({ properties }: { properties: Property[] }) {
  return (
    <Table
      headers={['Property', 'Location', 'Units', 'Occupancy', 'Actions']}
      empty={!properties.length ? 'No properties yet.' : undefined}
    >
      {properties.map(property => {
        const available = property.units.filter(
          unit => unit.tenant?.status !== 'joined',
        ).length;
        return (
          <tr key={property.id}>
            <td>
              <strong>{property.street}</strong>
            </td>
            <td>{property.city || '—'}</td>
            <td>{property.units.length}</td>
            <td>
              <Badge
                value={
                  available
                    ? `${available} available`
                    : property.units.length
                    ? 'occupied'
                    : 'No units'
                }
              />
            </td>
            <td>
              <Link href={tenancyPath(property.id)}>View property</Link>
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

export function LandlordHome() {
  const resource = useResource(loadLandlord);
  return (
    <>
      <Title
        title="Home"
        description="A clear view of your properties and what needs your attention."
        actions={
          <Link primary href="/landlord/properties/new">
            Add property
          </Link>
        }
      />
      <LoadState {...resource} />
      {resource.value && <LandlordOverview data={resource.value} />}
    </>
  );
}

function LandlordOverview({
  data: [housing, guided, maintenance],
}: {
  data: Awaited<ReturnType<typeof loadLandlord>>;
}) {
  const units = housing.properties.flatMap(property => property.units);
  const occupied = units.filter(
    unit => unit.tenant?.status === 'joined',
  ).length;
  const invites = units.filter(
    unit => unit.tenant?.status === 'pending',
  ).length;
  const open = maintenance.requests.filter(
    item => item.status !== 'resolved' && item.status !== 'draft',
  );
  const reviews = guided.inspections.filter(
    item => item.status === 'submitted',
  );
  const upcoming = guided.inspections
    .filter(item => editable(item.status) && !item.overdue)
    .sort((a, b) => a.due_at.localeCompare(b.due_at));
  const recent = [
    ...guided.inspections
      .filter(item => item.submitted_at || item.reviewed_at)
      .map(item => ({
        key: `inspection-${item.id}`,
        when: item.reviewed_at || item.submitted_at || item.due_at,
        title: item.reviewed_at
          ? 'Inspection reviewed'
          : 'Inspection submitted',
        detail: `${item.property} · ${item.unit}`,
        href: `/landlord/review/${item.id}`,
      })),
    ...maintenance.requests
      .filter(item => item.status !== 'draft')
      .map(item => ({
        key: `maintenance-${item.id}`,
        when: item.updated_at,
        title: `Maintenance · ${label(item.status)}`,
        detail: `${item.area} · ${item.unit}`,
        href: `/landlord/maintenance/${item.id}`,
      })),
  ]
    .sort((a, b) => b.when.localeCompare(a.when))
    .slice(0, 5);
  const stats = [
    [
      'Properties',
      housing.properties.length,
      'Manage your properties',
      '/landlord/properties',
    ],
    [
      'Rental units',
      units.length,
      `${occupied} occupied · ${units.length - occupied} available`,
      '/landlord/properties',
    ],
    [
      'Open maintenance',
      open.length,
      `${
        open.filter(item => item.urgency === 'urgent').length
      } urgent on this page`,
      '/landlord/maintenance',
    ],
    [
      'Inspections to review',
      reviews.length,
      'Human review required',
      '/landlord/review',
    ],
  ] as const;
  return (
    <div className="dw-stack">
      <div className="dw-metrics" aria-label="Portfolio summary">
        {stats.map(([title, value, details, href], index) => (
          <Link key={title} href={href}>
            <span>{title}</span>
            <strong>
              {(index === 2 && maintenance.next) || (index === 3 && guided.next)
                ? `${value}+`
                : value}
            </strong>
            <small>{details}</small>
          </Link>
        ))}
      </div>
      <div className="dw-columns">
        <Section title="Needs your attention">
          <div className="dw-stack-tight">
            {reviews.slice(0, 3).map(record => (
              <article key={record.id} className="dw-record">
                <div>
                  <Badge value="review ready" />
                  <h3>
                    {label(record.inspection_type)} · {record.unit}
                  </h3>
                  <small>
                    {record.property} · Compare inspection photos with the
                    baseline.
                  </small>
                </div>
                <Link button href={`/landlord/review/${record.id}`}>
                  Review inspection
                </Link>
              </article>
            ))}
            {open.slice(0, 3).map(record => (
              <article key={record.id} className="dw-record">
                <div>
                  <Badge
                    value={
                      record.urgency === 'urgent' ? 'urgent' : record.status
                    }
                  />
                  <h3>
                    {record.area} · {record.unit}
                  </h3>
                  <small>
                    {record.property} · {label(record.status)}
                  </small>
                </div>
                <Link button href={`/landlord/maintenance/${record.id}`}>
                  View request
                </Link>
              </article>
            ))}
            {invites > 0 && (
              <article className="dw-record">
                <div>
                  <Badge value="pending" />
                  <h3>
                    {invites} pending{' '}
                    {invites === 1 ? 'invitation' : 'invitations'}
                  </h3>
                </div>
                <Link button href="/landlord/tenants">
                  View invitations
                </Link>
              </article>
            )}
            {!(reviews.length || open.length || invites) && (
              <p className="dw-empty">
                Nothing needs your attention right now.
              </p>
            )}
          </div>
        </Section>
        <aside className="dw-panel dw-stack-tight">
          <h2>Coming up</h2>
          {upcoming.slice(0, 3).map(record => (
            <div key={record.id} className="dw-upcoming">
              <small>{date(record.due_at)}</small>
              <h3>{label(record.inspection_type)}</h3>
              <small>
                {record.property} · {record.unit}
              </small>
            </div>
          ))}
          {!upcoming.length && <p>No inspections scheduled.</p>}
          <Link button href="/landlord/inspections">
            View all inspections
          </Link>
        </aside>
      </div>
      <Section title="Your properties">
        <PropertyTable properties={housing.properties} />
      </Section>
      <Section title="Recent activity">
        <div className="dw-stack-tight">
          {recent.map(item => (
            <article key={item.key} className="dw-record">
              <div>
                <small>{date(item.when)}</small>
                <h3>{item.title}</h3>
                <p>{item.detail}</p>
              </div>
              <Link href={item.href}>Open record</Link>
            </article>
          ))}
          {!recent.length && (
            <p className="dw-empty">
              No recent inspection or maintenance activity.
            </p>
          )}
        </div>
      </Section>
    </div>
  );
}

export function TenantHome() {
  const resource = useResource(loadTenant);
  return (
    <>
      <Title
        title="Home"
        description="Your rental, responsibilities, and shared records in one place."
        actions={
          resource.value?.[0].unit && (
            <Link button href="/tenant/maintenance/new">
              Report maintenance
            </Link>
          )
        }
      />
      <LoadState {...resource} />
      {resource.value && <TenantOverview data={resource.value} />}
    </>
  );
}

function TenantOverview({
  data: [housing, guided, maintenance, updates],
}: {
  data: Awaited<ReturnType<typeof loadTenant>>;
}) {
  const shared = useResource(loadSharedDocuments);
  const upcoming = guided.inspections
    .filter(item => editable(item.status))
    .sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
  return (
    <div className="dw-stack">
      <div className="dw-columns">
        <article className="dw-panel dw-feature dw-stack-tight">
          {upcoming ? (
            <>
              <div className="dw-actions">
                <Badge
                  value={
                    upcoming.overdue
                      ? 'overdue'
                      : `Due ${date(upcoming.due_at)}`
                  }
                />
                <small>{label(upcoming.inspection_type)}</small>
              </div>
              <h2>A clear record starts with good photos.</h2>
              <p>
                Capture each inspection area from the same angle as the move-in
                baseline where possible.
              </p>
              <div className="dw-record">
                <div>
                  <strong>
                    {upcoming.progress} of {upcoming.required} photos added
                  </strong>
                  <br />
                  <small>{upcoming.steps.length} areas</small>
                </div>
                <Link primary href={`/tenant/inspection/${upcoming.id}`}>
                  {upcoming.progress
                    ? 'Continue inspection'
                    : 'Start inspection'}
                </Link>
              </div>
            </>
          ) : (
            <>
              <h2>No assigned inspections yet</h2>
              <p>New inspection assignments will appear here.</p>
              {!housing.unit && (
                <Link href="/tenant?compact=1">
                  Check for a unit invitation
                </Link>
              )}
            </>
          )}
        </article>
        <Section title="Your home">
          {housing.unit ? (
            <div className="dw-stack-tight">
              <h2>{housing.unit.street}</h2>
              <p className="dw-muted">
                {housing.unit.unit} · {housing.unit.city}
              </p>
              <dl className="dw-definition">
                <dt>Landlord</dt>
                <dd>{housing.unit.landlordName}</dd>
                <dt>Inspection areas</dt>
                <dd>{housing.unit.areaCount}</dd>
              </dl>
              <span>
                <Link button href="/tenant/unit">
                  View my unit
                </Link>
              </span>
            </div>
          ) : (
            <p className="dw-muted">
              Your unit will appear after you accept an invitation.
            </p>
          )}
        </Section>
      </div>
      <Section
        title="Maintenance"
        actions={
          <Link button href="/tenant/maintenance">
            View all requests
          </Link>
        }
      >
        <Table
          headers={['Issue', 'Reported', 'Urgency', 'Status', 'Actions']}
          empty={
            !maintenance.requests.length
              ? 'No maintenance requests.'
              : undefined
          }
        >
          {maintenance.requests.slice(0, 4).map(item => (
            <tr key={item.id}>
              <td>{item.area}</td>
              <td>{date(item.created_at)}</td>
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
                      : `/tenant/maintenance/${item.id}`
                  }
                >
                  {item.status === 'draft' ? 'Continue draft' : 'View request'}
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      </Section>
      <div className="dw-halves">
        <Section
          title="Your shared record"
          actions={<Link href="/tenant/documents">View documents</Link>}
        >
          <LoadState {...shared} />
          {shared.value?.documents.slice(0, 3).map(item => (
            <div className="dw-record" key={item.id}>
              <div>
                <strong>{item.name}</strong>
                <br />
                <small>{date(item.created_at)}</small>
              </div>
              <Link
                href={
                  item.inspection_id
                    ? `/tenant/documents/report/${item.inspection_id}`
                    : '/tenant/documents'
                }
              >
                View document
              </Link>
            </div>
          ))}
          {shared.value?.documents.length === 0 && (
            <p className="dw-muted">No documents have been shared.</p>
          )}
          <p>
            <Link href="/tenant/history">Condition history</Link>
          </p>
        </Section>
        <Section
          title="Recent updates"
          actions={<Link href="/tenant/notifications">View all</Link>}
        >
          <div className="dw-stack-tight">
            {updates.notifications?.slice(0, 3).map(item => (
              <div key={item.id}>
                <p>{item.message}</p>
                <small>{date(item.created_at)}</small>
              </div>
            ))}
            {!updates.notifications?.length && (
              <p className="dw-muted">No notifications yet.</p>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
