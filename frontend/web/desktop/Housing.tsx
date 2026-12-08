import { navigateWeb } from '../../src/navigation/browserLocation.web';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { request, authPost } from '../../src/services/api';
import { getAssignmentOptions } from '../../src/services/guidedInspectionService';
import { getApprovedBaseline } from '../../src/services/baselineService';
import {
  landlordApi,
  tenantApi,
  type LandlordState,
} from '../../src/services/leaseService';
import type { Property, Unit } from '../../src/types/housing';
import AddressFields from '../../src/maps/AddressFields';
import { emptyAddress } from '../../src/maps/types';
import PropertyMap from '../../src/maps/PropertyMap';
import { revealMapResult } from '../../src/maps/revealMapResult';
import { tenancyPath } from './Home';
import {
  Badge,
  Button,
  Confirm,
  date,
  Feedback,
  Link,
  LoadState,
  Section,
  Table,
  Title,
  useAction,
  useResource,
} from './ui';

const location = (property: Pick<Property, 'city' | 'state' | 'postalCode'>) =>
  [
    property.city,
    [property.state, property.postalCode].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ');
const propertyName = (property: Property) => property.name || property.street;

export function Properties({ route }: { route: string }) {
  const resource = useResource(landlordApi.state);
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [, , propertyId, segment, unitId, action] = route.split('/');
  const property = resource.value?.properties.find(
    item => item.id === propertyId,
  );
  const unit = property?.units.find(item => item.id === unitId);
  if (propertyId === 'new') return <PropertyForm />;
  if (resource.busy || resource.error || !resource.value)
    return <LoadState {...resource} />;
  if (!propertyId) {
    const properties = resource.value.properties.filter(item =>
      [
        propertyName(item),
        item.street,
        location(item),
        ...item.units.map(u => u.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    );
    return (
      <div className="dw-stack dw-map-page">
        <Title
          title="Properties"
          description="Manage your rental properties and units."
          actions={
            <Link primary href="/landlord/properties/new">
              Add property
            </Link>
          }
        />
        <div className="dw-filters">
          <input
            aria-label="Search properties"
            placeholder="Search address or unit"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </div>
        <div className="dw-map-columns">
          <div
            className="dw-stack dw-map-results"
            id="property-map-results"
            aria-label="Property results"
            role="region"
            tabIndex={0}
          >
            {properties.map(p => (
              <section
                className="dw-panel dw-stack-tight"
                key={p.id}
                id={'property-card-' + p.id}
                aria-label={p.street}
              >
                <Button
                  aria-pressed={selected === p.id}
                  onClick={() => setSelected(p.id)}
                >
                  {propertyName(p)}
                </Button>
                <p>{[p.street, location(p)].filter(Boolean).join(', ')}</p>
                {p.units.map(u => (
                  <Link key={u.id} href={tenancyPath(p.id, u.id)}>
                    Unit {u.name} · {u.bedrooms} bed · {u.bathrooms} bath ·{' '}
                    {u.tenant?.status === 'joined'
                      ? u.tenant.name || u.tenant.email
                      : 'Vacant'}
                  </Link>
                ))}
                <div className="dw-actions">
                  <Link href={tenancyPath(p.id)}>View property</Link>
                  <Link href={tenancyPath(p.id) + '/edit'}>Edit property</Link>
                  <Link href={tenancyPath(p.id, 'new')}>Add unit</Link>
                </div>
              </section>
            ))}
            {!properties.length && <p>No matching properties.</p>}
          </div>
          <div className="dw-panel dw-map-pane">
            <PropertyMap
              properties={properties}
              selected={selected}
              onSelect={id => {
                setSelected(id);
                revealMapResult('property-map-results', 'property-card-' + id);
              }}
            />
          </div>
        </div>
      </div>
    );
  }
  if (!property || (unitId && unitId !== 'new' && !unit))
    return (
      <>
        <Title title="Property or unit unavailable" />
        <Link href="/landlord/properties">Back to properties</Link>
      </>
    );
  if (segment === 'edit') return <PropertyForm property={property} />;
  if (unitId === 'new' || action === 'edit')
    return <UnitForm property={property} unit={unit} />;
  return unit ? (
    <UnitWorkspace property={property} unit={unit} />
  ) : (
    <>
      <Title
        title={propertyName(property)}
        description={[property.street, location(property)]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Link button href={tenancyPath(property.id) + '/edit'}>
              Edit property
            </Link>
            <Link primary href={tenancyPath(property.id, 'new')}>
              Add unit
            </Link>
          </>
        }
      />
      <Section title="Rental units">
        <Table
          headers={[
            'Unit',
            'Bedrooms',
            'Bathrooms',
            'Tenant',
            'Occupancy',
            'Actions',
          ]}
          empty={!property.units.length ? 'No units yet.' : undefined}
        >
          {property.units.map(item => (
            <tr key={item.id}>
              <td>
                <strong>{item.name}</strong>
              </td>
              <td>{item.bedrooms}</td>
              <td>{item.bathrooms}</td>
              <td>{item.tenant?.name || item.tenant?.email || '—'}</td>
              <td>
                <Badge value={item.tenant?.status || 'available'} />
              </td>
              <td>
                <Link href={tenancyPath(property.id, item.id)}>View unit</Link>
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}

function PropertyForm({ property }: { property?: Property }) {
  const action = useAction();
  const [address, setAddress] = useState({
    ...emptyAddress,
    street: property?.street || '',
    city: property?.city || '',
    state: property?.state || '',
    postalCode: property?.postalCode || '',
    placeId: property?.placeId || '',
  });
  const key = useRef(crypto.randomUUID());
  const back = property ? tenancyPath(property.id) : '/landlord/properties';
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      ...address,
      postal_code: address.postalCode,
    };
    action.run(async () => {
      if (
        !address.street.trim() ||
        !address.city.trim() ||
        !/^[A-Z]{2}$/.test(address.state) ||
        !/^\d{5}(-\d{4})?$/.test(address.postalCode)
      )
        throw new Error(
          'Enter a street address, city, two-letter state and ZIP code.',
        );
      const result = property
        ? await authPost<LandlordState>(
            `/landlord/properties/${property.id}/`,
            data,
          )
        : await landlordApi.addProperty({
            ...data,
            idempotency_key: key.current,
          });
      const destination =
        property?.id ||
        result.properties.find(item =>
          item.units.some(unit => unit.id === result.created_unit_id),
        )?.id;
      navigateWeb(destination ? tenancyPath(destination) : back);
    });
  };
  return (
    <>
      <Title
        title={property ? 'Edit property' : 'Add property'}
        description={
          property
            ? 'Update the address for this property.'
            : 'Set up the property, then add its first rental unit.'
        }
        actions={
          <Link button href={back}>
            Cancel
          </Link>
        }
      />
      <div className="dw-columns">
        <form className="dw-form" onSubmit={save}>
          <h2>Property information</h2>
          <label>
            Property name
            <input
              name="display_name"
              maxLength={160}
              defaultValue={property?.name}
            />
          </label>
          <AddressFields value={address} change={setAddress} />
          {!property && (
            <>
              <hr />
              <h2>First rental unit</h2>
              <label>
                Unit label
                <input
                  name="unit"
                  required
                  maxLength={100}
                  placeholder="Unit 1A"
                />
              </label>
              <UnitFields />
              <p className="dw-muted">
                You can set inspection areas and invite the tenant after
                creating the property.
              </p>
            </>
          )}
          <Feedback error={action.error} />
          <div className="dw-actions">
            <Button type="submit" primary disabled={action.busy}>
              {property ? 'Save property' : 'Create property'}
            </Button>
            <Link button href={back}>
              Cancel
            </Link>
          </div>
        </form>
        {!property && (
          <aside className="dw-panel dw-stack-tight">
            <h2>A clear start for every tenancy</h2>
            <p>Add the property and its first rental unit.</p>
            <p>Set the unit’s inspection areas.</p>
            <p>Invite the tenant by email.</p>
            <p>
              Create a move-in baseline to start the shared condition record.
            </p>
          </aside>
        )}
      </div>
    </>
  );
}

function UnitFields({ unit }: { unit?: Unit }) {
  return (
    <div className="dw-halves">
      <label>
        Bedrooms
        <input
          name="bedrooms"
          type="number"
          min={0}
          max={20}
          step={1}
          required
          defaultValue={unit?.bedrooms || '1'}
        />
      </label>
      <label>
        Bathrooms
        <input
          name="bathrooms"
          type="number"
          min={0}
          max={20.5}
          step={0.5}
          required
          defaultValue={unit?.bathrooms || '1'}
        />
      </label>
    </div>
  );
}

function UnitForm({ property, unit }: { property: Property; unit?: Unit }) {
  const action = useAction();
  const key = useRef(crypto.randomUUID());
  const back = tenancyPath(property.id, unit?.id);
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = {
      name: form.get('name'),
      bedrooms: form.get('bedrooms'),
      bathrooms: form.get('bathrooms'),
      areas: String(form.get('areas'))
        .split('\n')
        .map(area => area.trim())
        .filter(Boolean),
    };
    if (data.areas.length < 5 || data.areas.length > 20) {
      action.run(async () => {
        throw new Error('Enter 5–20 distinct inspection areas, one per line.');
      });
      return;
    }
    action.run(async () => {
      if (unit)
        await landlordApi.updateUnit(unit.id, {
          ...data,
          revision: unit.revision,
        });
      else
        await landlordApi.addUnit(property.id, {
          ...data,
          idempotency_key: key.current,
        });
      navigateWeb(back);
    });
  };
  return (
    <>
      <Title
        title={unit ? 'Edit unit' : 'Add unit'}
        description={property.street}
      />
      <form className="dw-form dw-narrow" onSubmit={save}>
        <label>
          Unit label
          <input
            name="name"
            required
            maxLength={100}
            defaultValue={unit?.name}
          />
        </label>
        <UnitFields unit={unit} />
        <label>
          Inspection areas{' '}
          <small>
            Enter 5–20 unique areas, one per line. Saved inspections keep their
            original configuration.
          </small>
          <textarea
            name="areas"
            required
            rows={7}
            defaultValue={(
              unit?.areas || [
                'Entry',
                'Living room',
                'Kitchen',
                'Bathroom',
                'Bedroom',
              ]
            ).join('\n')}
          />
        </label>
        <Feedback error={action.error} />
        <div className="dw-actions">
          <Button primary type="submit" disabled={action.busy}>
            Save unit
          </Button>
          <Link button href={back}>
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}

function UnitWorkspace({ property, unit }: { property: Property; unit: Unit }) {
  const options = useResource(getAssignmentOptions);
  const configured = options.value?.units.find(item => item.id === unit.id);
  const baseline = options.value?.templates.find(
    template => template.id === configured?.baseline_template_id,
  );
  const photoCount = (area: string) =>
    (baseline?.steps || configured?.configured_steps || [])
      .filter(step => step.room.toLowerCase() === area.toLowerCase())
      .reduce((total, step) => total + step.count, 0);
  const base = tenancyPath(property.id, unit.id);
  return (
    <div className="dw-stack">
      <Title
        title={unit.name}
        description={[property.street, location(property)]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Link button href={base + '/edit'}>
              Edit unit
            </Link>
            <Link
              primary
              href={`/landlord/inspections/schedule?unit=${unit.id}`}
            >
              Schedule inspection
            </Link>
          </>
        }
      />
      <div className="dw-panel">
        <dl className="dw-unit-metrics">
          <div>
            <dt>Tenant</dt>
            <dd>{unit.tenant?.name || unit.tenant?.email || 'Unassigned'}</dd>
          </div>
          <div>
            <dt>Occupancy</dt>
            <dd>
              <Badge
                value={
                  unit.tenant?.status === 'joined' ? 'occupied' : 'available'
                }
              />
            </dd>
          </div>
          <div>
            <dt>Move-in baseline</dt>
            <dd>
              {unit.baselineRecordedOn
                ? date(unit.baselineRecordedOn)
                : 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt>Rooms</dt>
            <dd>
              {unit.bedrooms} bed · {unit.bathrooms} bath
            </dd>
          </div>
        </dl>
      </div>
      <div className="dw-actions">
        <Link href={`/landlord/tenants?unit=${unit.id}`}>Manage tenant</Link>
        <Link href={`/landlord/history?unit=${unit.id}`}>
          Condition history
        </Link>
        <Link href={`/landlord/documents?unit=${unit.id}`}>Documents</Link>
      </div>
      <div className="dw-columns">
        <Section
          title="Inspection areas"
          actions={
            <Link button href={base + '/edit'}>
              Edit areas
            </Link>
          }
        >
          <LoadState {...options} />
          <Table headers={['Area', 'Required photos', 'Status']}>
            {unit.areas.map(area => (
              <tr key={area}>
                <td>{area}</td>
                <td>{photoCount(area) || '—'}</td>
                <td>
                  <Badge value="active" />
                </td>
              </tr>
            ))}
          </Table>
        </Section>
        <aside className="dw-panel dw-stack-tight">
          <h2>Shared condition record</h2>
          <p>
            {unit.baselineRecordedOn
              ? 'A move-in baseline is available for this unit.'
              : 'Record the unit’s move-in condition before comparing it with future inspections.'}
          </p>
          <Link button href={`/landlord/baseline/${unit.id}`}>
            {unit.baselineRecordedOn ? 'View baseline' : 'Record baseline'}
          </Link>
        </aside>
      </div>
    </div>
  );
}

export function Tenants() {
  const resource = useResource(landlordApi.state);
  const action = useAction();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState(
    () => new URLSearchParams(window.location.search).get('unit') || '',
  );
  const [email, setEmail] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    message: string;
    label: string;
    danger?: boolean;
    run: () => void;
  }>();
  const rows =
    resource.value?.properties.flatMap(property =>
      property.units.map(unit => ({ property, unit })),
    ) || [];
  const selectedRow = rows.find(row => row.unit.id === selected);
  const available = rows.filter(
    row => !row.unit.tenant || row.unit.tenant.status === 'declined',
  );
  const term = query.trim().toLowerCase();
  const directory = rows.filter(({ property, unit }) => {
    const tenant = unit.tenant;
    return (
      tenant &&
      (!filter || filter === property.id) &&
      (!status || status === tenant.status) &&
      `${tenant.name || ''} ${tenant.email}`.toLowerCase().includes(term)
    );
  });

  const send = async (unit: Unit, address: string, replace?: string) => {
    const result = await authPost<LandlordState>(
      `/landlord/units/${unit.id}/tenant/`,
      { email: address, invitation_id: replace },
    );
    resource.setValue(result);
    setReplacing(false);
    const delivery = result.properties
      .flatMap(item => item.units)
      .find(item => item.id === unit.id)?.tenant?.delivery;
    if (!['firebase-accepted', 'email-accepted'].includes(delivery || '')) {
      throw new Error(
        delivery === 'quota-exceeded'
          ? 'Invitation saved, but the email quota was reached.'
          : delivery === 'uncertain'
          ? 'Invitation saved. Email delivery could not be confirmed.'
          : 'Invitation saved, but the email was not accepted for delivery.',
      );
    }
  };
  const remove = (unit: Unit) => {
    const joined = unit.tenant?.status === 'joined';
    setConfirmation({
      title: joined ? 'End tenant assignment?' : 'Cancel invitation?',
      message: joined
        ? 'The tenant will lose access to this unit. Historical records and their account are preserved.'
        : 'The existing invitation link will stop working.',
      label: joined ? 'End assignment' : 'Cancel invitation',
      danger: true,
      run: () =>
        action.run(
          async () => {
            resource.setValue(
              await request<LandlordState>(
                `/landlord/units/${unit.id}/tenant/`,
                {
                  method: 'DELETE',
                  body: JSON.stringify({
                    action: joined ? 'end-assignment' : 'revoke',
                    assignment_id: unit.assignmentId,
                    invitation_id: unit.tenant?.invitationId,
                  }),
                },
              ),
            );
          },
          joined ? 'Tenant assignment ended.' : 'Invitation canceled.',
        ),
    });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const unit = selectedRow?.unit;
    if (!unit) return;
    if (replacing && unit.tenant?.invitationId)
      setConfirmation({
        title: 'Replace pending invitation?',
        message: 'This sends a new email and replaces the previous link.',
        label: 'Send replacement',
        run: () =>
          action.run(
            () => send(unit, email, unit.tenant?.invitationId),
            'Invitation email accepted for delivery.',
          ),
      });
    else
      action.run(
        () => send(unit, email),
        'Invitation email accepted for delivery.',
      );
  };
  return (
    <div className="dw-stack">
      <Title
        title="Tenants"
        description="Manage the people and invitations connected to your units."
      />
      <LoadState {...resource} />
      <Feedback error={action.error} notice={action.notice} />
      {resource.value && (
        <>
          <div className="dw-filters">
            <input
              aria-label="Search tenants"
              placeholder="Search name or email"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
            <select
              aria-label="Filter by property"
              value={filter}
              onChange={event => setFilter(event.target.value)}
            >
              <option value="">All properties</option>
              {resource.value.properties.map(property => (
                <option key={property.id} value={property.id}>
                  {propertyName(property)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={status}
              onChange={event => setStatus(event.target.value)}
            >
              <option value="">All statuses</option>
              <option value="joined">Joined</option>
              <option value="pending">Pending</option>
              <option value="declined">Declined</option>
            </select>
          </div>
          <div className="dw-columns">
            <Section title="Tenant directory">
              <Table
                headers={['Tenant', 'Unit', 'Status', 'Actions']}
                empty={
                  !directory.length
                    ? 'No matching tenants or invitations.'
                    : undefined
                }
              >
                {directory.map(({ property, unit }) => {
                  const tenant = unit.tenant!;
                  return (
                    <tr key={unit.id}>
                      <td>
                        <strong>{tenant.name || tenant.email}</strong>
                        {tenant.name && (
                          <>
                            <br />
                            <small>{tenant.email}</small>
                          </>
                        )}
                      </td>
                      <td>
                        {unit.name}
                        <br />
                        <small>{propertyName(property)}</small>
                      </td>
                      <td>
                        <Badge value={tenant.status} />
                        {tenant.delivery && (
                          <>
                            <br />
                            <small>
                              {tenant.delivery.replaceAll('-', ' ')}
                            </small>
                          </>
                        )}
                      </td>
                      <td>
                        <div className="dw-actions">
                          <Link href={tenancyPath(property.id, unit.id)}>
                            View unit
                          </Link>
                          {tenant.status === 'pending' &&
                            tenant.invitationId && (
                              <>
                                <Button
                                  disabled={action.busy}
                                  onClick={() =>
                                    setConfirmation({
                                      title: 'Resend invitation?',
                                      message:
                                        'A fresh link will replace the previous link.',
                                      label: 'Resend invitation',
                                      run: () =>
                                        action.run(
                                          () =>
                                            send(
                                              unit,
                                              tenant.email,
                                              tenant.invitationId,
                                            ),
                                          'Invitation email accepted for delivery.',
                                        ),
                                    })
                                  }
                                >
                                  Resend
                                </Button>
                                <Button
                                  disabled={action.busy}
                                  onClick={() => {
                                    setSelected(unit.id);
                                    setEmail(tenant.email);
                                    setReplacing(true);
                                    document
                                      .getElementById('invite-email')
                                      ?.focus();
                                  }}
                                >
                                  Edit email
                                </Button>
                              </>
                            )}
                          {tenant.status !== 'declined' && (
                            <Button
                              danger
                              disabled={action.busy}
                              onClick={() => remove(unit)}
                            >
                              {tenant.status === 'joined'
                                ? 'End assignment'
                                : 'Cancel invite'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            </Section>
            <aside className="dw-panel">
              <form className="dw-form" onSubmit={submit}>
                <div>
                  <h2>
                    {replacing ? 'Edit pending invitation' : 'Invite a tenant'}
                  </h2>
                  <p>Connect a tenant to their rental unit by email.</p>
                </div>
                <label>
                  Unit
                  <select
                    required
                    value={selected}
                    onChange={event => setSelected(event.target.value)}
                    disabled={replacing}
                  >
                    <option value="">Choose a unit</option>
                    {replacing && selectedRow && (
                      <option value={selectedRow.unit.id}>
                        {propertyName(selectedRow.property)} ·{' '}
                        {selectedRow.unit.name}
                      </option>
                    )}
                    {available.map(({ property, unit }) => (
                      <option key={unit.id} value={unit.id}>
                        {propertyName(property)} · {unit.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Email address
                  <input
                    id="invite-email"
                    type="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={event => setEmail(event.target.value)}
                  />
                </label>
                <div className="dw-actions">
                  <Button
                    type="submit"
                    primary
                    disabled={action.busy || (!replacing && !available.length)}
                  >
                    {replacing ? 'Replace invitation' : 'Send invitation'}
                  </Button>
                  {replacing && (
                    <Button
                      onClick={() => {
                        setReplacing(false);
                        setSelected('');
                        setEmail('');
                      }}
                    >
                      Cancel edit
                    </Button>
                  )}
                </div>
                {!available.length && !replacing && (
                  <p className="dw-muted">
                    There are no units available to invite a tenant to.
                  </p>
                )}
              </form>
            </aside>
          </div>
        </>
      )}
      {confirmation && (
        <Confirm
          title={confirmation.title}
          message={confirmation.message}
          action={confirmation.label}
          danger={confirmation.danger}
          onCancel={() => setConfirmation(undefined)}
          onConfirm={() => {
            setConfirmation(undefined);
            confirmation.run();
          }}
        />
      )}
    </div>
  );
}

export function MyUnit() {
  const resource = useResource(tenantApi.state);
  const unit = resource.value?.unit;
  const loadBaseline = useCallback(
    () => (unit ? getApprovedBaseline(unit.unitId) : Promise.resolve(null)),
    [unit],
  );
  const baseline = useResource(loadBaseline);
  return (
    <>
      <Title
        title="My unit"
        description={
          unit
            ? [unit.street, location(unit)].filter(Boolean).join(' · ')
            : undefined
        }
      />
      <LoadState {...resource} />
      {unit && (
        <div className="dw-columns">
          <Section title={unit.unit}>
            <dl className="dw-definition">
              <dt>Landlord</dt>
              <dd>{unit.landlordName}</dd>
              <dt>Bedrooms</dt>
              <dd>{unit.bedrooms}</dd>
              <dt>Bathrooms</dt>
              <dd>{unit.bathrooms}</dd>
            </dl>
            <h3>Inspection areas</h3>
            {unit.areas?.length ? (
              <ul>
                {unit.areas.map(area => (
                  <li key={area}>{area}</li>
                ))}
              </ul>
            ) : (
              <p>{unit.areaCount} configured areas</p>
            )}
          </Section>
          <aside className="dw-panel dw-stack-tight">
            <h2>Shared condition record</h2>
            <LoadState {...baseline} />
            {baseline.value && (
              <Link button href={`/tenant/baseline/${unit.unitId}`}>
                View move-in baseline
              </Link>
            )}
            <Link button href="/tenant/history">
              Condition history
            </Link>
            <Link button href="/tenant/documents">
              Documents
            </Link>
          </aside>
        </div>
      )}
      {resource.value && !unit && (
        <p>No unit has been assigned to your account.</p>
      )}
    </>
  );
}
