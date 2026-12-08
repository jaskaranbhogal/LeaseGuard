import { navigateWeb } from '../../src/navigation/browserLocation.web';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import type { Asset } from 'react-native-image-picker';
import PhotoReview from '../../src/components/PhotoReview';
import * as maintenance from '../../src/services/maintenanceService';
import { launchCamera, launchImageLibrary } from '../imagePicker';
import { Evidence } from './Review';
import {
  Button,
  Confirm,
  Feedback,
  Link,
  LoadState,
  Section,
  Title,
  useAction,
  useResource,
} from './ui';

export function ReportMaintenance() {
  const draftId =
    new URLSearchParams(window.location.search).get('draftId') || '';
  const load = useCallback(
    async () => ({
      units: await maintenance.assignedUnits(),
      draft: draftId ? await maintenance.getMaintenance(draftId) : undefined,
    }),
    [draftId],
  );
  const resource = useResource(load);
  return (
    <div className="dw-stack">
      <Title
        title="Report maintenance"
        description="Tell your landlord what needs attention."
      />
      <LoadState {...resource} />
      {resource.value && !resource.error && <ReportForm {...resource.value} />}
    </div>
  );
}

function ReportForm({
  units,
  draft: original,
}: {
  units: maintenance.AssignedUnit[];
  draft?: maintenance.MaintenanceRequest;
}) {
  const [unit, setUnit] = useState(original?.unit_id || units[0]?.id || '');
  const [area, setArea] = useState(original?.area || '');
  const [description, setDescription] = useState(original?.description || '');
  const [urgency, setUrgency] = useState(original?.urgency || 'normal');
  const [draft, setDraft] = useState(original);
  const [queue, setQueue] = useState<Asset[]>([]);
  const [retry, setRetry] = useState<Asset>();
  const [review, setReview] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const creationKey = useRef(crypto.randomUUID());
  const action = useAction();
  const valid = Boolean(unit && area.trim() && description.trim());
  const remaining = 20 - (draft?.photos.length || 0);
  const rental = units.find(item => item.id === unit);
  const fields = () => ({
    area: area.trim(),
    description: description.trim(),
    urgency,
  });
  async function save() {
    const next = draft
      ? await maintenance.saveDraft(draft.id, fields())
      : await maintenance.createDraft(unit, fields(), creationKey.current);
    setDraft(next);
    return next;
  }
  const pick = (camera: boolean) =>
    action.run(async () => {
      if (!valid || remaining <= 0) return;
      const response = await (camera ? launchCamera : launchImageLibrary)({
        mediaType: 'photo',
        selectionLimit: remaining,
      });
      if (response.errorCode)
        throw new Error(response.errorMessage || 'Unable to load photos.');
      setQueue(response.assets ?? []);
    });
  const upload = (asset: Asset, fromQueue: boolean) =>
    action.run(async () => {
      if (fromQueue) setQueue(items => items.slice(1));
      setRetry(asset);
      const record = await save();
      setDraft(
        await maintenance.uploadMaintenancePhoto(record.id, asset, () => {}),
      );
      setRetry(undefined);
    });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || retry || queue.length) return;
    if (!review) {
      setReview(true);
      return;
    }
    action.run(async () => {
      const record = await save();
      setDraft(await maintenance.submitMaintenance(record.id));
    });
  }
  if (draft && draft.status !== 'draft')
    return (
      <Section title="Request submitted">
        <p>Your landlord can now review the request.</p>
        <Link button href={`/tenant/maintenance/${draft.id}`}>
          View saved request
        </Link>
      </Section>
    );
  return (
    <div className="dw-desktop-form">
      <form className="dw-stack" onSubmit={submit}>
        <Feedback error={action.error} />
        {!units.length && (
          <p>An assigned unit is required before you can report maintenance.</p>
        )}
        {review ? (
          <Section title="Review request">
            <p>
              {area} · {urgency}
            </p>
            <p>{description}</p>
            <p>{draft?.photos.length ?? 0} photos attached</p>
          </Section>
        ) : (
          <>
            <Section title="Request details">
              <fieldset className="dw-stack-tight" disabled={action.busy}>
                {units.length > 1 && (
                  <label>
                    Rental unit
                    <select
                      value={unit}
                      disabled={Boolean(draft)}
                      onChange={e => setUnit(e.target.value)}
                    >
                      {units.map(item => (
                        <option key={item.id} value={item.id}>
                          {item.property} · {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Area
                  <input
                    required
                    maxLength={120}
                    value={area}
                    onChange={e => setArea(e.target.value)}
                  />
                </label>
                <label>
                  Description
                  <textarea
                    required
                    maxLength={2000}
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                  />
                </label>
                <label>
                  Urgency
                  <select
                    value={urgency}
                    onChange={e =>
                      setUrgency(
                        e.target.value === 'urgent' ? 'urgent' : 'normal',
                      )
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>
              </fieldset>
            </Section>
            <Section title="Supporting photos">
              <p>Optional · {20 - remaining} of 20 photos saved</p>
              <div className="dw-actions">
                <Button
                  disabled={
                    action.busy || !valid || remaining <= 0 || Boolean(retry)
                  }
                  onClick={() => pick(false)}
                >
                  Choose photos
                </Button>
                <Button
                  disabled={
                    action.busy || !valid || remaining <= 0 || Boolean(retry)
                  }
                  onClick={() => pick(true)}
                >
                  Take photo
                </Button>
                {retry && (
                  <>
                    <Button
                      disabled={action.busy}
                      onClick={() => upload(retry, false)}
                    >
                      Retry accepted photo
                    </Button>
                    <Button
                      disabled={action.busy}
                      onClick={() => setRetry(undefined)}
                    >
                      Discard failed upload
                    </Button>
                  </>
                )}
              </div>
              {draft && (
                <div className="dw-photo-grid">
                  {draft.photos.map((photo, i) => (
                    <div key={photo.id}>
                      {photo.available && (
                        <Evidence
                          title={`Photo ${i + 1}`}
                          url={maintenance.maintenancePhotoUrl(
                            draft.id,
                            photo.id,
                          )}
                        />
                      )}
                      <Button
                        disabled={action.busy}
                        onClick={() =>
                          action.run(async () =>
                            setDraft(
                              await maintenance.removePhoto(draft.id, photo.id),
                            ),
                          )
                        }
                      >
                        Remove photo {i + 1}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </>
        )}
        <div className="dw-actions">
          <Link button href="/tenant/maintenance">
            Cancel
          </Link>
          {review && (
            <Button disabled={action.busy} onClick={() => setReview(false)}>
              Edit request
            </Button>
          )}
          <Button
            type="submit"
            primary
            disabled={
              action.busy ||
              !valid ||
              Boolean(retry) ||
              queue.length > 0 ||
              draft?.photos.some(photo => photo.state !== 'ready')
            }
          >
            {review ? 'Submit request' : 'Review request'}
          </Button>
          {draft?.status === 'draft' && (
            <Button danger disabled={action.busy} onClick={() => setConfirmDiscard(true)}>
              Discard Draft
            </Button>
          )}
        </div>
      </form>
      <aside className="dw-stack-tight">
        <Section title="Before submitting">
          <h3>Show the issue</h3>
          <p>Add photos if they help explain the problem.</p>
          <h3>Add context</h3>
          <p>Describe what needs repair and when it began.</p>
          <h3>Share with your landlord</h3>
          <p>Your landlord can review the request once it is submitted.</p>
        </Section>
        {rental && (
          <Section title="Your rental">
            <p>
              {rental.property} · {rental.label}
            </p>
          </Section>
        )}
      </aside>
      {!!queue.length && !retry && (
        <PhotoReview
          key={queue[0].uri}
          asset={queue[0]}
          remaining={Math.max(0, queue.length - 1)}
          onDiscard={() => setQueue(items => items.slice(1))}
          onAccept={selected => upload(selected, true)}
        />
      )}
      {confirmDiscard && draft?.status === 'draft' && (
        <Confirm title="Discard maintenance draft?"
          message="This draft will be removed from your maintenance list."
          action="Discard Draft" danger
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            action.run(async () => {
              await maintenance.discardMaintenanceDraft(draft.id);
              navigateWeb('/tenant/maintenance');
            });
          }}
        />
      )}
    </div>
  );
}
