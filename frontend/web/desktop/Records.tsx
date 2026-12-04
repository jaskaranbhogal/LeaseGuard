import { lazy, Suspense, useCallback, useState, type FormEvent } from 'react';
import { authorizedFetch, request } from '../../src/services/api.web';
import { getApprovedBaseline } from '../../src/services/baselineService';
import {
  comparisonPhotoUrl,
  getGuided,
  guidedPhotoUrl,
  listGuided,
  type GuidedInspection,
} from '../../src/services/guidedInspectionService';
import { landlordApi, tenantApi } from '../../src/services/leaseService';
import { listMaintenance } from '../../src/services/maintenanceService';
import { Evidence } from './Review';
import { inspectionLink } from './Workflows';
import {
  Badge,
  Button,
  date,
  Feedback,
  label,
  Link,
  LoadState,
  Section,
  Title,
  useAction,
  useResource,
} from './ui';

type Role = 'landlord' | 'tenant';
type DocumentRow = {
  id: string;
  unit_id: string;
  unit: string;
  property: string;
  name: string;
  kind: 'lease' | 'condition-report' | 'inspection-report';
  inspection_id?: string | null;
  created_at: string;
};
type DocumentPage = { documents: DocumentRow[]; next: string | null };
const PdfPreview = lazy(() => import('./PdfPreview'));
const endpoint = '/housing/documents/';
const unitParam = () =>
  new URLSearchParams(window.location.search).get('unit') || '';
const roleUnits = {
  landlord: async () =>
    (await landlordApi.state()).properties.flatMap(property =>
      property.units.map(unit => ({
        id: unit.id,
        label: `${property.street} · ${unit.name}`,
        baselineDate: unit.baselineRecordedOn,
      })),
    ),
  tenant: async () => {
    const { unit } = await tenantApi.state();
    return unit
      ? [
          {
            id: unit.unitId,
            label: `${unit.street} · ${unit.unit}`,
            baselineDate: undefined,
          },
        ]
      : [];
  },
};
const listDocuments = (unit: string, before?: string) => {
  const query = new URLSearchParams();
  if (unit) query.set('unit', unit);
  if (before) query.set('before', before);
  return request<DocumentPage>(endpoint + (query.size ? '?' + query : ''));
};
async function fetchPdf(id: string, signal?: AbortSignal) {
  const response = await authorizedFetch(
    endpoint + encodeURIComponent(id) + '/',
    { signal },
  );
  if (
    !response.ok ||
    !response.headers.get('Content-Type')?.startsWith('application/pdf')
  ) {
    throw new Error('The PDF is unavailable or you no longer have access.');
  }
  const blob = await response.blob();
  if (!blob.size || blob.size > 8 * 1024 * 1024)
    throw new Error('The PDF exceeds the supported size.');
  return blob;
}

async function download(id: string, name: string) {
  const url = URL.createObjectURL(await fetchPdf(id));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export function Documents({ role }: { role: Role }) {
  const [unit, setUnit] = useState(unitParam);
  const [uploadUnit, setUploadUnit] = useState(unitParam);
  const [preview, setPreview] = useState<DocumentRow>();
  const previewId = preview?.id;
  const loadPdf = useCallback(
    (signal: AbortSignal) => fetchPdf(previewId || '', signal),
    [previewId],
  );
  const units = useResource(roleUnits[role]);
  const source = useResource(useCallback(() => listDocuments(unit), [unit]));
  const upload = useAction();
  const action = useAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get('pdf');
    upload.run(async () => {
      if (
        !(file instanceof File) ||
        file.size === 0 ||
        file.size > 8 * 1024 * 1024
      )
        throw new Error('Choose a PDF up to 8 MB.');
      const response = await authorizedFetch(endpoint, {
        method: 'POST',
        body,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(result?.detail || 'Document could not be saved.');
      form.reset();
      setUnit(uploadUnit);
      source.refresh();
    }, 'Document uploaded.');
  };
  return (
    <div className="dw-stack">
      <Title
        title="Documents"
        description="Lease agreements and condition reports organized by rental unit."
      />
      <LoadState {...units} />
      <div className="dw-columns">
        <div className="dw-stack">
          <div className="dw-filters">
            <select
              aria-label="Filter documents by unit"
              value={unit}
              onChange={event => setUnit(event.target.value)}
            >
              <option value="">All units</option>
              {units.value?.map(item => (
                <option value={item.id} key={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <LoadState {...source} />
          <Feedback error={action.error} />
          {source.value?.documents.map(item => (
            <article className="dw-record" key={item.id}>
              <div>
                <h3>{item.name}</h3>
                <p>
                  {item.property} · {item.unit}
                </p>
                <small>
                  {label(item.kind)} · {date(item.created_at)}
                </small>
              </div>
              <div className="dw-actions">
                {item.inspection_id ? (
                  <Link
                    button
                    href={`/${role}/documents/report/${item.inspection_id}`}
                  >
                    View report
                  </Link>
                ) : (
                  <Button onClick={() => setPreview(item)}>Preview PDF</Button>
                )}
                <Button
                  disabled={action.busy}
                  onClick={() => action.run(() => download(item.id, item.name))}
                >
                  Download PDF
                </Button>
              </div>
            </article>
          ))}
          {source.value?.documents.length === 0 && (
            <p className="dw-empty">No shared documents are available.</p>
          )}
          {source.value?.next && (
            <div>
              <Button
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    const prior = source.value;
                    if (!prior?.next) return;
                    const page = await listDocuments(unit, prior.next);
                    source.setValue({
                      documents: [...prior.documents, ...page.documents],
                      next: page.next,
                    });
                  })
                }
              >
                Load more
              </Button>
            </div>
          )}
        </div>
        {role === 'landlord' && (
          <aside className="dw-panel">
            <form className="dw-form" onSubmit={submit}>
              <h2>Upload document</h2>
              <label>
                Rental unit
                <select
                  name="unit_id"
                  required
                  value={uploadUnit}
                  onChange={event => setUploadUnit(event.target.value)}
                >
                  <option value="">Choose a unit</option>
                  {units.value?.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Document type
                <select name="kind">
                  <option value="lease">Lease agreement</option>
                  <option value="condition-report">Condition report</option>
                </select>
              </label>
              <label>
                Choose a PDF file
                <input
                  type="file"
                  name="pdf"
                  accept="application/pdf,.pdf"
                  required
                />
              </label>
              <p className="dw-muted">
                Up to 8 MB. Documents are shared with the tenant currently
                assigned to this unit.
              </p>
              <Feedback error={upload.error} notice={upload.notice} />
              <div>
                <Button
                  primary
                  type="submit"
                  disabled={upload.busy || !units.value?.length}
                >
                  Upload document
                </Button>
              </div>
            </form>
          </aside>
        )}
      </div>
      {preview && (
        <Suspense fallback={<p role="status">Loading PDF preview…</p>}>
          <PdfPreview
            name={preview.name}
            fetchPdf={loadPdf}
            close={() => setPreview(undefined)}
          />
        </Suspense>
      )}
    </div>
  );
}

export function ConditionHistory({ role }: { role: Role }) {
  const [unit, setUnit] = useState(unitParam);
  const [filter, setFilter] = useState('');
  const units = useResource(roleUnits[role]);
  const selected =
    unit || (role === 'tenant' ? units.value?.[0]?.id || '' : '');
  const baseline = useResource(
    useCallback(async () => {
      if (!selected || role !== 'tenant') return null;
      return getApprovedBaseline(selected);
    }, [role, selected]),
  );
  const baselineDate =
    baseline.value?.approved_at ||
    units.value?.find(item => item.id === selected)?.baselineDate;
  const source = useResource(
    useCallback(async () => {
      const [inspections, maintenance, documents] = await Promise.all([
        listGuided(),
        listMaintenance(),
        listDocuments(selected),
      ]);
      return { inspections, maintenance, documents };
    }, [selected]),
  );
  const next = useAction();
  const timeline = [
    ...(source.value?.inspections.inspections || [])
      .filter(
        item =>
          (!selected || item.unit_id === selected) &&
          ['submitted', 'reviewed'].includes(item.status),
      )
      .map(item => ({
        key: item.id,
        kind: 'inspection',
        title: `${label(item.inspection_type)} inspection`,
        description: `${item.property} · ${item.unit} · ${item.progress} photos`,
        when: item.reviewed_at || item.submitted_at || item.due_at,
        status: item.status,
        href: inspectionLink(role, item),
      })),
    ...(source.value?.maintenance.requests || [])
      .filter(
        item =>
          (!selected || item.unit_id === selected) && item.status !== 'draft',
      )
      .map(item => ({
        key: item.id,
        kind: 'maintenance',
        title: `Maintenance · ${item.area}`,
        description: `${item.property} · ${item.unit}`,
        when: item.updated_at,
        status: item.status,
        href: `/${role}/maintenance/${item.id}`,
      })),
  ]
    .filter(item => !filter || item.kind === filter)
    .sort((a, b) => b.when.localeCompare(a.when));
  const reports =
    source.value?.documents.documents.filter(item => item.inspection_id) || [];
  return (
    <div className="dw-stack">
      <Title
        title="Condition history"
        description="The shared record of inspections, evidence, and maintenance."
      />
      <div className="dw-panel dw-filters">
        {role === 'landlord' && (
          <select
            aria-label="Filter history by unit"
            value={unit}
            onChange={event => setUnit(event.target.value)}
          >
            <option value="">All units</option>
            {units.value?.map(item => (
              <option value={item.id} key={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        )}
        {[
          ['', 'All events'],
          ['inspection', 'Inspections'],
          ['maintenance', 'Maintenance'],
        ].map(([value, title]) => (
          <Button
            key={title}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {title}
          </Button>
        ))}
      </div>
      <LoadState {...units} />
      <LoadState {...source} />
      <div className="dw-columns">
        <Section title="Timeline">
          <div className="dw-stack-tight">
            {timeline.map(item => (
              <article className="dw-record" key={item.key}>
                <div>
                  <small>{date(item.when)}</small>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <Badge value={item.status} />
                </div>
                <Link button href={item.href}>
                  View record
                </Link>
              </article>
            ))}
            {!timeline.length && source.value && (
              <p className="dw-empty">No matching records.</p>
            )}
            {(source.value?.inspections.next ||
              source.value?.maintenance.next) && (
              <div>
                <Button
                  disabled={next.busy}
                  onClick={() =>
                    next.run(async () => {
                      const prior = source.value;
                      if (!prior) return;
                      const [inspections, maintenance] = await Promise.all([
                        prior.inspections.next
                          ? listGuided(prior.inspections.next)
                          : { inspections: [], next: null },
                        prior.maintenance.next
                          ? listMaintenance(prior.maintenance.next)
                          : { requests: [], next: null },
                      ]);
                      source.setValue({
                        ...prior,
                        inspections: {
                          inspections: [
                            ...prior.inspections.inspections,
                            ...inspections.inspections,
                          ],
                          next: inspections.next,
                        },
                        maintenance: {
                          requests: [
                            ...prior.maintenance.requests,
                            ...maintenance.requests,
                          ],
                          next: maintenance.next,
                        },
                      });
                    })
                  }
                >
                  Load older records
                </Button>
              </div>
            )}
            <Feedback error={next.error} />
          </div>
        </Section>
        <aside className="dw-panel dw-stack-tight">
          <h2>Move-in to move-out</h2>
          {role === 'tenant' && <LoadState {...baseline} />}
          <p>
            {baselineDate
              ? `Move-in baseline approved ${date(baselineDate)}.`
              : 'Choose a unit to review its condition record.'}
          </p>
          {baselineDate && (
            <Link button href={`/${role}/baseline/${selected}`}>
              View move-in baseline
            </Link>
          )}
          <h3>Finalized inspection reports</h3>
          {reports.slice(0, 5).map(item => (
            <Link
              key={item.id}
              href={`/${role}/documents/report/${item.inspection_id}`}
            >
              {item.unit} · {item.name}
            </Link>
          ))}
          {!reports.length && source.value && (
            <p>No PDFs have been finalized for this selection.</p>
          )}
          <Link
            button
            href={`/${role}/documents${
              selected ? `?unit=${encodeURIComponent(selected)}` : ''
            }`}
          >
            View documents
          </Link>
        </aside>
      </div>
    </div>
  );
}

function reportFindings(record: GuidedInspection) {
  return record.comparisons.flatMap(comparison => {
    const photo = record.photos.find(item => item.id === comparison.photo_id);
    const room =
      record.steps.find(step => step.id === photo?.step_id)?.room ||
      'Inspection area';
    return (comparison.result?.findings || []).flatMap((finding, index) => {
      const decision =
        comparison.finding_decisions?.[index] ?? comparison.decision;
      if (decision !== 'confirmed' && decision !== 'resolved') return [];
      return [
        {
          key: `${comparison.id}-${index}`,
          room,
          description: finding.description,
          severity: comparison.result?.severity,
        },
      ];
    });
  });
}

export function Report({ role, id }: { role: Role; id: string }) {
  const source = useResource(useCallback(() => getGuided(id), [id]));
  const action = useAction();
  const [preview, setPreview] = useState(false);
  const loadPdf = useCallback(
    (signal: AbortSignal) => fetchPdf(id, signal),
    [id],
  );
  const record = source.value;
  return (
    <>
      <Title
        title={
          record
            ? `${label(record.inspection_type)} inspection report`
            : 'Inspection report'
        }
        description={record && `${record.property} · ${record.unit}`}
        actions={
          <>
            <Link button href={`/${role}/documents`}>
              Back to documents
            </Link>
            <Link button href={`/${role}/history`}>
              Condition history
            </Link>
            {record?.has_report && (
              <Button onClick={() => setPreview(true)}>Preview PDF</Button>
            )}
            {record?.has_report && (
              <Button
                primary
                disabled={action.busy}
                onClick={() =>
                  action.run(() =>
                    download(
                      id,
                      `${record.inspection_type}-inspection-report.pdf`,
                    ),
                  )
                }
              >
                Download PDF
              </Button>
            )}
          </>
        }
      />
      <LoadState {...source} />
      <Feedback error={action.error} />
      {record && !record.has_report && (
        <p className="dw-empty">
          No finalized report is available for this inspection.
        </p>
      )}
      {record?.has_report && (
        <div className="dw-stack">
          <div className="dw-panel dw-stack-tight">
            <h2>Finalized inspection</h2>
            <p>
              Inspected {date(record.submitted_at)} · Finalized{' '}
              {date(record.reviewed_at)}
            </p>
            <p>
              {record.reviewer_name && `${record.reviewer_name} · `}
              {record.steps.length} inspection areas · {record.photos.length}{' '}
              submitted photos
            </p>
            {record.review_observations && (
              <p>Landlord observations: {record.review_observations}</p>
            )}
          </div>
          <Section title="Confirmed findings">
            {reportFindings(record).map(item => (
              <article key={item.key} className="dw-record">
                <div>
                  <h3>{item.room}</h3>
                  <p>{item.description || 'Observed change'}</p>
                </div>
                {item.severity && <Badge value={item.severity} />}
              </article>
            ))}
            {!reportFindings(record).length && (
              <p>No findings were confirmed.</p>
            )}
            <p className="dw-muted">
              The report records observed condition and does not establish
              tenant responsibility.
            </p>
          </Section>
          {record.steps.map(step => (
            <Section key={step.id} title={step.room}>
              <div className="dw-stack-tight">
                {record.photos
                  .filter(photo => photo.step_id === step.id)
                  .map(photo => {
                    const comparison = record.comparisons.find(
                      item => item.photo_id === photo.id,
                    );
                    return (
                      <div key={photo.id} className="dw-halves">
                        <Evidence
                          title={`Baseline photo ${photo.slot + 1}`}
                          url={
                            comparison?.baseline_photo_id
                              ? comparisonPhotoUrl(
                                  id,
                                  comparison.baseline_photo_id,
                                  comparison.id,
                                )
                              : undefined
                          }
                        />
                        <Evidence
                          title={`Submitted photo ${photo.slot + 1}`}
                          url={guidedPhotoUrl(id, photo.id)}
                        />
                      </div>
                    );
                  })}
              </div>
            </Section>
          ))}
        </div>
      )}
      {preview && record && (
        <Suspense fallback={<p role="status">Loading PDF preview…</p>}>
          <PdfPreview
            name={`${label(record.inspection_type)} inspection report`}
            fetchPdf={loadPdf}
            close={() => setPreview(false)}
          />
        </Suspense>
      )}
    </>
  );
}
