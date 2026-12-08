import { navigateWeb } from '../../src/navigation/browserLocation.web';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Asset } from 'react-native-image-picker';
import { useAuth } from '../../src/context/AuthContext';
import EvidenceNotes from '../../src/components/EvidenceNotes';
import PhotoReview from '../../src/components/PhotoReview';
import {
  createGuidedMaintenance,
  getGuided,
  guidedAction,
  guidedPhotoUrl,
  uploadGuided,
  type GuidedInspection,
} from '../../src/services/guidedInspectionService';
import { launchCamera } from '../imagePicker';
import { Evidence } from './Review';
import {
  Badge,
  Button,
  Confirm,
  Feedback,
  Link,
  LoadState,
  Title,
  date,
  useAction,
  useResource,
} from './ui';
import './guided.css';

const inspections = '/tenant/inspections';
const maintenance = '/tenant/maintenance/new';
const titles: Record<string, string> = {
  'move-in': 'Move-in inspection',
  periodic: 'Routine inspection',
  'move-out': 'Move-out inspection',
  'follow-up': 'Follow-up inspection',
};
const inspectionTitle = (record: GuidedInspection) =>
  titles[record.inspection_type] || 'Photo inspection';

export function Guided({ id }: { id: string }) {
  const load = useCallback(() => getGuided(id), [id]);
  const resource = useResource(load);
  const action = useAction();
  const { checking, sessionError } = useAuth();
  const camera = useRef<AbortController>(null);
  useEffect(() => {
    if (checking || sessionError) camera.current?.abort();
  }, [checking, sessionError]);
  useEffect(() => () => camera.current?.abort(), []);
  const [index, setIndex] = useState(0);
  const [retaking, setRetaking] = useState(false);
  const [asset, setAsset] = useState<Asset>();
  const [retry, setRetry] = useState<{ asset: Asset; note: string }>();
  const [progress, setProgress] = useState<number>();
  const [confirming, setConfirming] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const record = resource.value;
  if (!record || resource.error) return <LoadState {...resource} />;

  const slots = record.steps.flatMap(step =>
    Array.from({ length: step.count }, (_, slot) => ({ ...step, slot })),
  );
  const step = slots[index] ?? slots[0];
  const match = (photo: { step_id: string; slot: number }) =>
    photo.step_id === step?.id && photo.slot === step?.slot;
  const photo = record.photos.find(match);
  const baseline = record.baseline_photos.find(match);
  const baselineUrl = baseline
    ? guidedPhotoUrl(id, baseline.id, true)
    : undefined;
  const editable = ['assigned', 'draft', 'retake'].includes(record.status);
  const complete = record.progress === record.required;
  const reviewing = !editable || (complete && !retaking);
  const busy = action.busy || resource.busy || Boolean(asset);
  const canDiscard = record.inspection_type === 'move-in' && record.status === 'draft';

  function select(next: number) {
    setIndex(next);
    setRetry(undefined);
  }

  async function capture() {
    const controller = new AbortController();
    camera.current = controller;
    const result = await launchCamera(
      { mediaType: 'photo', quality: 0.8 },
      controller.signal,
    );
    camera.current = null;
    if (controller.signal.aborted) return;
    if (result.errorCode)
      throw new Error(result.errorMessage || 'Camera unavailable.');
    if (result.assets?.[0]) setAsset(result.assets[0]);
  }

  async function save(selected: Asset, note = '') {
    if (!step || !record) return;
    setAsset(undefined);
    setRetry({ asset: selected, note });
    setProgress(0);
    try {
      const saved = await uploadGuided(
        record,
        step.id,
        step.slot,
        selected,
        setProgress,
      );
      resource.setValue(saved);
      setRetry(undefined);
      const uploaded = saved.photos.find(match);
      if (uploaded && note.trim()) {
        try {
          resource.setValue(
            await guidedAction(saved, 'notes', {
              photo_id: uploaded.id,
              note: note.trim(),
              kind: 'observation',
            }),
          );
        } catch {
          throw new Error(
            'Your photo was saved. Add the observation again below.',
          );
        }
      }
      setRetaking(false);
      setIndex(previous => Math.min(previous + 1, slots.length - 1));
    } finally {
      setProgress(undefined);
    }
  }

  return (
    <>
      <Title
        title={reviewing ? 'Review your photos' : inspectionTitle(record)}
        description={`${record.property} · ${record.unit} · Due ${date(
          record.due_at,
        )}`}
        actions={
          <Link button href={inspections}>
            Back to inspections
          </Link>
        }
      />
      <Feedback error={action.error} />
      <div className="dw-panel dw-guided-progress">
        <div>
          <Badge value={record.status} />{' '}
          <strong>
            {record.progress} of {record.required} photos saved
          </strong>
        </div>
        <progress
          aria-label="Inspection progress"
          value={record.progress}
          max={Math.max(record.required, 1)}
        />
        <Button disabled={busy} onClick={resource.refresh}>
          Refresh saved progress
        </Button>
        {canDiscard && (
          <Button danger disabled={busy} onClick={() => setConfirmDiscard(true)}>
            Discard Draft
          </Button>
        )}
      </div>
      {record.history
        .filter(item => item.reason)
        .map((item, i) => (
          <div className="dw-panel dw-guided-warning" key={`${item.at}-${i}`}>
            <strong>Retake requested</strong>
            <p>{item.reason}</p>
          </div>
        ))}
      {!!record.uploads.length && (
        <Feedback notice="Some uploads need recovery. Retry after the upload lease expires." />
      )}
      {reviewing ? (
        <>
          <div className="dw-guided-review">
            {record.photos.map(saved => (
              <section key={saved.id} className="dw-panel">
                <Evidence
                  title={`${
                    record.steps.find(area => area.id === saved.step_id)
                      ?.room || 'Inspection area'
                  } · Photo ${saved.slot + 1}`}
                  url={guidedPhotoUrl(id, saved.id)}
                />
                <EvidenceNotes notes={saved.notes} />
                {editable && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      select(
                        slots.findIndex(
                          area =>
                            area.id === saved.step_id &&
                            area.slot === saved.slot,
                        ),
                      );
                      setRetaking(true);
                    }}
                  >
                    Retake photo
                  </Button>
                )}
              </section>
            ))}
          </div>
          {!record.photos.length && (
            <p className="dw-empty">No photos are available.</p>
          )}
          {editable && (
            <div className="dw-panel dw-guided-progress">
              <p>
                You can retake photos before submitting. Your landlord can
                review them after submission.
              </p>
              <Button
                primary
                disabled={busy || !complete}
                onClick={() => setConfirming(true)}
              >
                Submit inspection
              </Button>
            </div>
          )}
        </>
      ) : (
        step && (
          <div className="dw-guided-layout">
            <nav className="dw-panel dw-photo-steps" aria-label="Photo areas">
              <h2>Photo areas</h2>
              {slots.map((area, i) => {
                const saved = record.photos.some(
                  p => p.step_id === area.id && p.slot === area.slot,
                );
                return (
                  <button
                    key={`${area.id}-${area.slot}`}
                    type="button"
                    disabled={busy}
                    aria-current={i === index ? 'step' : undefined}
                    onClick={() => select(i)}
                  >
                    <span>
                      {area.room}
                      {area.count > 1 ? ` · Photo ${area.slot + 1}` : ''}
                    </span>
                    <small>{saved ? 'Saved' : 'To do'}</small>
                  </button>
                );
              })}
            </nav>
            <section className="dw-panel dw-capture">
              <small>
                Step {index + 1} of {slots.length}
              </small>
              <h2>{step.room}</h2>
              <div className="dw-guided-review">
                {baselineUrl && (
                  <Evidence title="Move-in baseline" url={baselineUrl} />
                )}
                {photo ? (
                  <Evidence
                    title="Saved inspection photo"
                    url={guidedPhotoUrl(id, photo.id)}
                  />
                ) : (
                  <div className="dw-empty">
                    Capture a photo of this area to save it to your draft.
                  </div>
                )}
              </div>
              {baseline && <EvidenceNotes notes={baseline.notes} baseline />}
              {photo && (
                <EvidenceNotes
                  key={photo.id}
                  notes={photo.notes}
                  busy={busy}
                  onSave={(note, kind) =>
                    action.run(async () =>
                      resource.setValue(
                        await guidedAction(record, 'notes', {
                          photo_id: photo.id,
                          note,
                          kind,
                        }),
                      ),
                    )
                  }
                />
              )}
              {progress !== undefined && (
                <p role="status">
                  {progress < 100
                    ? 'Uploading photo…'
                    : 'Waiting for secure storage confirmation…'}
                </p>
              )}
              <div className="dw-actions">
                <Button
                  primary
                  disabled={busy}
                  onClick={() => action.run(capture)}
                >
                  {photo ? 'Retake photo' : 'Capture photo'}
                </Button>
                {retry && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      action.run(() => save(retry.asset, retry.note))
                    }
                  >
                    Retry same photo
                  </Button>
                )}
              </div>
              <div className="dw-capture-nav dw-actions">
                <Button
                  disabled={busy || index === 0}
                  onClick={() => select(index - 1)}
                >
                  Previous
                </Button>
                <Button
                  disabled={busy || index === slots.length - 1}
                  onClick={() => select(index + 1)}
                >
                  Next
                </Button>
                {retaking ? (
                  <Button disabled={busy} onClick={() => setRetaking(false)}>
                    Back to review
                  </Button>
                ) : (
                  !busy && (
                    <Link href={inspections}>Save &amp; finish later</Link>
                  )
                )}
              </div>
            </section>
            <aside className="dw-panel dw-capture-tips">
              <h2>Capture instructions</h2>
              <p>
                {step.instructions ||
                  'Stand back, keep the camera level and turn on the lights.'}
              </p>
              {baseline && (
                <p>
                  Match the angle and framing of your move-in photo where
                  possible.
                </p>
              )}
              <p>Keep the area visible and check that the photo is in focus.</p>
            </aside>
          </div>
        )
      )}
      {record.status === 'reviewed' && (
        <section className="dw-panel dw-guided-history">
          <h2>Landlord review completed</h2>
          {record.reviewed_at && <p>{date(record.reviewed_at)}</p>}
          {record.shared_review_notes && <p>{record.shared_review_notes}</p>}
          {record.confirmed_findings?.map((finding, index) => (
            <p key={index}>
              {finding.room} · {finding.description}
            </p>
          ))}
          {record.has_report ? (
            <Link button href={`/tenant/documents/report/${id}`}>
              View finalized report
            </Link>
          ) : (
            <p>No finalized report is available yet.</p>
          )}
          {record.comparisons.map(comparison => (
            <div key={comparison.id}>
              {comparison.decision === 'confirmed' && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    action.run(async () => {
                      const draft = await createGuidedMaintenance(
                        id,
                        comparison.id,
                      );
                      navigateWeb(
                        `${maintenance}?draftId=${encodeURIComponent(
                          draft.maintenance_id,
                        )}`,
                      );
                    })
                  }
                >
                  Create maintenance follow-up
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
      {record.status === 'retake' && (
        <Link button href={maintenance}>
          Report maintenance follow-up
        </Link>
      )}
      {asset && !checking && !sessionError && (
        <PhotoReview
          key={`${step?.id}-${step?.slot}`}
          asset={asset}
          step={step?.room}
          baselineUri={baselineUrl}
          remaining={record.required - record.progress}
          onDiscard={() => setAsset(undefined)}
          withNote
          onAccept={(selected, note) => action.run(() => save(selected, note))}
        />
      )}
      {confirming && !checking && !sessionError && (
        <Confirm
          title="Submit inspection?"
          message="Your landlord will be able to review the saved photos. You can only replace photos if a retake is requested."
          action="Submit inspection"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            action.run(async () => {
              const saved = await guidedAction(record, 'submit');
              navigateWeb(`/tenant/submitted/${saved.id}`);
            });
          }}
        />
      )}
      {canDiscard && confirmDiscard && !checking && !sessionError && (
        <Confirm
          title="Discard move-in draft?"
          message="This clears your saved progress so you can start the assigned inspection again."
          action="Discard Draft"
          danger
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            action.run(async () => {
              resource.setValue(await guidedAction(record, 'discard-draft'));
              select(0);
              setRetaking(false);
            });
          }}
        />
      )}
    </>
  );
}

export function Submitted({ id }: { id: string }) {
  const load = useCallback(() => getGuided(id), [id]);
  const resource = useResource(load);
  const record = resource.value;
  if (!record || resource.error) return <LoadState {...resource} />;
  const submitted = ['submitted', 'reviewed'].includes(record.status);
  const submittedAt =
    record.submitted_at ??
    record.history
      .filter(item => ['submit', 'submitted'].includes(item.action))
      .at(-1)?.at;
  return (
    <section className="dw-panel dw-submitted">
      <Badge value={record.status} />
      <Title
        title={
          record.status === 'reviewed'
            ? 'Inspection reviewed'
            : submitted
            ? 'Inspection submitted'
            : 'Inspection status'
        }
        description={
          record.status === 'reviewed'
            ? 'Your landlord completed the inspection review.'
            : submitted
            ? 'Your landlord can now review your photos.'
            : 'The server has not confirmed submission for this inspection.'
        }
      />
      <dl className="dw-record-summary">
        <dt>Inspection</dt>
        <dd>
          {inspectionTitle(record)} · {record.unit}
        </dd>
        <dt>Photos</dt>
        <dd>
          {record.progress} of {record.required} documented
        </dd>
        {submittedAt && (
          <>
            <dt>Submitted</dt>
            <dd>{date(submittedAt)}</dd>
          </>
        )}
      </dl>
      <div className="dw-actions">
        <Link primary href={submitted ? '/tenant' : `/tenant/inspection/${id}`}>
          {submitted ? 'Back to home' : 'Open inspection'}
        </Link>
        {record.status === 'reviewed' && (
          <Link button href={`/tenant/inspection/${id}`}>
            View review feedback
          </Link>
        )}
        <Link button href={inspections}>
          View inspections
        </Link>
      </div>
    </section>
  );
}
