import { navigateWeb } from '../../src/navigation/browserLocation.web';
import { StyleSheet } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import EvidenceImage from '../../src/components/EvidenceImage.web';
import {
  comparisonPhotoUrl,
  getGuided,
  guidedAction,
  guidedPhotoUrl,
  type Photo,
  type GuidedInspection,
} from '../../src/services/guidedInspectionService';
import {
  Badge,
  Button,
  Confirm,
  date,
  Feedback,
  label,
  Link,
  LoadState,
  Title,
  useAction,
  useResource,
} from './ui';

function matchingBaselinePhoto(record: GuidedInspection, photo?: Photo) {
  return photo && record.baseline_photos.find(
    item => item.step_id === photo.step_id && item.slot === photo.slot,
  );
}

export function baselineEvidenceUrl(
  record: GuidedInspection,
  photo?: Photo,
  comparison?: Pick<GuidedInspection['comparisons'][number], 'id' | 'baseline_photo_id'>,
) {
  if (comparison?.baseline_photo_id) {
    return comparisonPhotoUrl(record.id, comparison.baseline_photo_id, comparison.id);
  }
  const baseline = matchingBaselinePhoto(record, photo);
  return baseline ? guidedPhotoUrl(record.id, baseline.id, true) : undefined;
}

export function Review({
  id,
  controls = false,
}: {
  id: string;
  controls?: boolean;
}) {
  const resource = useResource(useCallback(() => getGuided(id), [id]));
  return (
    <>
      <LoadState {...resource} />
      {resource.value && controls && (
        <InspectionControls
          record={resource.value}
          onSaved={resource.setValue}
        />
      )}
      {resource.value && (
        <Comparison
          record={resource.value}
          onSaved={resource.setValue}
          refresh={resource.refresh}
        />
      )}
    </>
  );
}

function InspectionControls({
  record,
  onSaved,
}: {
  record: GuidedInspection;
  onSaved: (record: GuidedInspection) => void;
}) {
  const action = useAction();
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const approve = () =>
    action.run(async () => {
      const supersedes =
        record.active_baseline_id && record.baseline_source_id !== record.id
          ? record.active_baseline_id
          : undefined;
      onSaved(
        await guidedAction(
          record,
          'approve-baseline',
          supersedes ? { supersedes } : {},
        ),
      );
    }, 'Move-in baseline approved.');
  return (
    <section className="dw-panel dw-stack-tight">
      <h2>Inspection controls</h2>
      <p>
        {record.property} · {record.unit} · {label(record.status)}
      </p>
      <Feedback error={action.error} notice={action.notice} />
      {record.status === 'submitted' && (
        <div className="dw-actions">
          <label>
            Retake reason{' '}
            <input
              value={reason}
              onChange={event => setReason(event.target.value)}
            />
          </label>
          <Button
            disabled={action.busy || !reason.trim()}
            onClick={() =>
              action.run(async () => {
                onSaved(
                  await guidedAction(record, 'retake', {
                    reason: reason.trim(),
                  }),
                );
              }, 'Retake requested.')
            }
          >
            Request retake
          </Button>
        </div>
      )}
      {record.inspection_type === 'move-in' &&
        ['submitted', 'reviewed'].includes(record.status) && (
          <Button
            disabled={action.busy}
            onClick={() => {
              if (
                record.active_baseline_id &&
                record.baseline_source_id !== record.id
              )
                setConfirming(true);
              else approve();
            }}
          >
            Approve move-in baseline
          </Button>
        )}
      {confirming && (
        <Confirm
          title="Supersede the approved baseline?"
          message="The previous baseline and its evidence remain available."
          action="Supersede and approve"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            approve();
          }}
        />
      )}
    </section>
  );
}

type ComparisonRecord = GuidedInspection['comparisons'][number];

function complete(entry: ComparisonRecord) {
  if (entry.status !== 'completed') return false;
  if (entry.decision) return true;
  const count = entry.result?.findings.length || 0;
  return (
    count > 0 &&
    entry.finding_decisions?.length === count &&
    entry.finding_decisions.every(decision => Boolean(decision))
  );
}

function Comparison({
  record,
  onSaved,
  refresh,
}: {
  record: GuidedInspection;
  onSaved: (next: GuidedInspection) => void;
  refresh: () => void;
}) {
  const [stepId, setStepId] = useState(record.steps[0]?.id);
  const [slot, setSlot] = useState(0);
  const [findingIndex, setFinding] = useState(0);
  const [observations, setObservations] = useState(
    record.review_observations || '',
  );
  const [sharedNotes, setSharedNotes] = useState(
    record.shared_review_notes || '',
  );
  const [finalize, setFinalize] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [large, setLarge] = useState(false);
  const action = useAction();
  const step = record.steps.find(item => item.id === stepId) || record.steps[0];
  const photos = record.photos
    .filter(item => item.step_id === step?.id)
    .sort((a, b) => a.slot - b.slot);
  const photo = photos.find(item => item.slot === slot) || photos[0];
  const comparison = record.comparisons.find(
    item => item.photo_id === photo?.id,
  );
  const baseline = matchingBaselinePhoto(record, photo);
  const findings = comparison?.result?.findings || [];
  const finding = findings[findingIndex];
  const decisions = comparison?.finding_decisions;
  const decision = decisions?.[findingIndex] ?? comparison?.decision;
  const total = record.comparisons.length;
  const reviewed = record.comparisons.filter(complete).length;
  const finalizable =
    (record.status === 'submitted' || record.status === 'reviewed') &&
    reviewed === total &&
    record.photos.length > 0;
  const canCompare =
    record.status === 'submitted' && photo && baseline && !comparison;
  const baselineUrl = baselineEvidenceUrl(record, photo, comparison);
  const currentUrl = comparison?.current_photo_id
    ? comparisonPhotoUrl(record.id, comparison.current_photo_id, comparison.id)
    : photo
    ? guidedPhotoUrl(record.id, photo.id)
    : undefined;
  useEffect(() => {
    if (!zoom) return;
    const dialog = document.getElementById(
      'dw-evidence-zoom',
    ) as HTMLDialogElement | null;
    dialog?.showModal();
    return () => dialog?.close();
  }, [zoom]);

  const update = (name: string, fields?: object, notice?: string) =>
    action.run(async () => {
      onSaved(await guidedAction(record, name, fields));
    }, notice);
  const decide = (next: 'confirmed' | 'dismissed' | 'manual-review') => {
    if (!comparison) return;
    update(
      'decision',
      {
        comparison_id: comparison.id,
        decision: next,
        ...(finding ? { finding_index: findingIndex } : {}),
      },
      'Decision saved.',
    );
  };

  return (
    <div className="dw-stack">
      <Title
        title="AI inspection review"
        description={`${record.property} · ${record.unit} · ${label(
          record.inspection_type,
        )} · ${date(record.submitted_at || record.due_at)}`}
        actions={
          <>
            <Link button href="/landlord/review">
              Back to AI review
            </Link>
            <Link button href={`/landlord/inspection/${record.id}`}>
              Inspection controls
            </Link>
          </>
        }
      />
      <div className="dw-review-banner">
        <Badge
          value={record.status === 'submitted' ? 'needs review' : record.status}
        />
        <span>
          AI findings are suggestions. Confirm or dismiss changes before adding
          them to the shared record.
        </span>
      </div>
      <div className="dw-panel dw-record dw-review-progress">
        <div>
          <h2>
            {record.status === 'reviewed'
              ? 'Review complete'
              : 'Complete your review'}
          </h2>
          <p>
            {reviewed} of {total} generated comparisons reviewed ·{' '}
            {record.steps.length} inspection areas
          </p>
        </div>
        <div className="dw-actions">
          <Button onClick={refresh}>Refresh</Button>
          {['submitted', 'reviewed'].includes(record.status) &&
            !record.has_report && (
              <Button
                primary
                disabled={!finalizable || action.busy}
                onClick={() => setFinalize(true)}
              >
                Finalize inspection
              </Button>
            )}
          {record.has_report && (
            <Link primary href={`/landlord/documents/report/${record.id}`}>
              View inspection report
            </Link>
          )}
        </div>
      </div>
      <Feedback error={action.error} notice={action.notice} />
      <div className="dw-review-grid">
        <div className="dw-stack-tight">
          <div className="dw-section-title">
            <h2>{step?.room || 'Inspection evidence'}</h2>
            <div className="dw-actions">
              {photos.length > 1 && (
                <select
                  aria-label="Photo in this area"
                  value={photo?.slot}
                  onChange={event => {
                    setSlot(Number(event.target.value));
                    setFinding(0);
                  }}
                >
                  {photos.map(item => (
                    <option key={item.id} value={item.slot}>
                      Photo {item.slot + 1}
                    </option>
                  ))}
                </select>
              )}
              {(baselineUrl || currentUrl) && (
                <>
                  <Button
                    aria-pressed={large}
                    onClick={() => setLarge(current => !current)}
                  >
                    {large ? 'Fit photos' : 'Zoom'}
                  </Button>
                  <Button onClick={() => setZoom(true)}>Enlarge</Button>
                </>
              )}
            </div>
          </div>
          <div className={`dw-halves${large ? ' dw-zoomed' : ''}`}>
            <Evidence
              title="Move-in baseline"
              dateLabel={record.baseline_approved_at}
              url={baselineUrl}
            />
            <Evidence
              title="Latest inspection"
              dateLabel={record.submitted_at}
              url={currentUrl}
            />
          </div>
          <nav className="dw-area-rail" aria-label="Inspection areas">
            {record.steps.map(item => (
              <button
                key={item.id}
                className="dw-template"
                type="button"
                aria-pressed={item.id === step?.id}
                onClick={() => {
                  setStepId(item.id);
                  setSlot(0);
                  setFinding(0);
                }}
              >
                <strong>{item.room}</strong>
                <small>
                  {item.count} {item.count === 1 ? 'photo' : 'photos'} required
                </small>
              </button>
            ))}
          </nav>
        </div>
        <aside className="dw-panel dw-stack-tight">
          <h2>
            {findings.length
              ? `Finding ${findingIndex + 1} of ${findings.length}`
              : 'Analysis and review'}
          </h2>
          {comparison?.status === 'pending' && (
            <>
              <p>Analysis is pending. Check its status before retrying.</p>
              <Button
                disabled={action.busy}
                onClick={() => update('compare', { photo_id: photo?.id })}
              >
                Check analysis
              </Button>
            </>
          )}
          {comparison?.status === 'completed' && (
            <>
              {finding && (
                <>
                  <h3>{finding.description || 'Suggested change'}</h3>
                  {comparison?.result?.severity && (
                    <div>
                      <Badge value={comparison.result.severity} />
                    </div>
                  )}
                </>
              )}
              <p>
                {comparison.result?.summary ||
                  'No AI result is available. Review the evidence manually.'}
              </p>
              {!findings.length &&
                comparison.result?.analysis_status === 'completed' &&
                comparison.result.classification === 'none' && (
                  <p>No change was suggested for this photo.</p>
                )}
              {findings.length > 1 && (
                <div className="dw-actions">
                  <Button
                    disabled={findingIndex === 0}
                    onClick={() => setFinding(value => value - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={findingIndex >= findings.length - 1}
                    onClick={() => setFinding(value => value + 1)}
                  >
                    Next
                  </Button>
                </div>
              )}
              {decision && (
                <div>
                  <Badge value={decision} />
                </div>
              )}
              {record.status === 'submitted' && (
                <div className="dw-actions">
                  {finding ? (
                    <>
                      <Button
                        primary
                        disabled={action.busy}
                        onClick={() => decide('confirmed')}
                      >
                        Confirm finding
                      </Button>
                      <Button
                        disabled={action.busy}
                        onClick={() => decide('dismissed')}
                      >
                        Dismiss finding
                      </Button>
                    </>
                  ) : (
                    <Button
                      primary
                      disabled={action.busy || Boolean(decision)}
                      onClick={() => decide('manual-review')}
                    >
                      Mark reviewed
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
          {!comparison &&
            (canCompare ? (
              <>
                <p>No analysis has been requested for this photo.</p>
                <Button
                  primary
                  disabled={action.busy}
                  onClick={() => update('compare', { photo_id: photo.id })}
                >
                  Compare with AI
                </Button>
              </>
            ) : (
              <p>
                {photo
                  ? 'No matching baseline or AI result is available. Review the submitted photo manually.'
                  : 'No submitted photo is available for this area.'}
              </p>
            ))}
          <hr />
          <label className="dw-field">
            Private review notes
            <textarea
              rows={5}
              maxLength={2000}
              value={observations}
              readOnly={record.status !== 'submitted'}
              onChange={event => setObservations(event.target.value)}
              placeholder="Add notes for property managers"
            />
          </label>
          <label className="dw-field">
            Notes shared with tenant
            <textarea
              rows={4}
              maxLength={2000}
              value={sharedNotes}
              readOnly={!!record.has_report || !!record.report_pending}
              onChange={event => setSharedNotes(event.target.value)}
            />
          </label>
          {record.report_failed && (
            <p role="alert">The PDF could not be saved. Retry finalization.</p>
          )}
          <p className="dw-muted">
            Confirmed findings describe condition. They do not establish tenant
            responsibility.
          </p>
        </aside>
      </div>
      {finalize && (
        <Confirm
          title="Finalize inspection?"
          message="LeaseGuard will save a private PDF to Documents and Condition history. The review and report will be saved together."
          action="Finalize and save report"
          onCancel={() => setFinalize(false)}
          onConfirm={() => {
            setFinalize(false);
            action.run(async () => {
              const next = await guidedAction(record, 'finalize-report', {
                observations,
                shared_notes: sharedNotes,
              });
              onSaved(next);
              navigateWeb(`/landlord/documents/report/${record.id}`);
            });
          }}
        />
      )}
      {zoom && (
        <dialog
          id="dw-evidence-zoom"
          className="dw-dialog dw-evidence-dialog"
          aria-label="Enlarged comparison"
          onCancel={() => setZoom(false)}
        >
          <div className="dw-section-title">
            <h2>{step?.room || 'Evidence'}</h2>
            <Button autoFocus onClick={() => setZoom(false)}>
              Close
            </Button>
          </div>
          <div className="dw-halves">
            <Evidence title="Move-in baseline" url={baselineUrl} large />
            <Evidence title="Latest inspection" url={currentUrl} large />
          </div>
        </dialog>
      )}
    </div>
  );
}

export function Evidence({
  title,
  url,
  dateLabel,
  large,
}: {
  title: string;
  url?: string;
  dateLabel?: string | null;
  large?: boolean;
}) {
  return (
    <div className="dw-evidence">
      <h3>{title}</h3>
      {dateLabel && <small>{date(dateLabel)}</small>}
      {url ? (
        <EvidenceImage
          source={{ uri: url }}
          accessibilityLabel={title}
          style={large ? evidenceStyles.large : evidenceStyles.normal}
        />
      ) : (
        <p className="dw-empty">No photo available</p>
      )}
    </div>
  );
}

const evidenceStyles = StyleSheet.create({
  large: { height: 490 },
  normal: { height: 320 },
});
