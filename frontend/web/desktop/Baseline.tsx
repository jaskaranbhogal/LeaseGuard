import { useCallback, useState } from 'react';
import type { Asset } from 'react-native-image-picker';
import PhotoReview from '../../src/components/PhotoReview';
import { landlordApi } from '../../src/services/leaseService';
import {
  approveBaseline,
  approvedBaselinePhotoUrl,
  baselinePhotoUrl,
  createBaseline,
  discardBaselineDraft,
  getApprovedBaseline,
  getBaselineDraft,
  getBaselines,
  uploadBaseline,
  versionPhotoUrl,
  type BaselineDraft,
} from '../../src/services/baselineService';
import {
  createTemplate,
  getAssignmentOptions,
  type Step,
} from '../../src/services/guidedInspectionService';
import { launchCamera, launchImageLibrary } from '../imagePicker';
import { Evidence } from './Review';
import { tenancyPath } from './Home';
import {
  Badge,
  Button,
  Confirm,
  Feedback,
  Link,
  LoadState,
  Section,
  Title,
  date,
  useAction,
  useResource,
} from './ui';

export function Baseline({ initialUnit = '' }: { initialUnit?: string }) {
  const options = useResource(getAssignmentOptions);
  const [unit, setUnit] = useState(initialUnit);
  return (
    <div className="dw-stack">
      <Title
        title="Move-in baseline"
        description="Establish the shared condition record before the tenant moves in."
        actions={
          <Link button href="/landlord/inspections">
            Back to inspections
          </Link>
        }
      />
      <LoadState {...options} />
      {options.value && (
        <>
          <label className="dw-stack-tight">
            Property and unit
            <select
              value={unit}
              onChange={event => setUnit(event.target.value)}
            >
              <option value="">Choose a unit</option>
              {options.value.units.map(item => (
                <option key={item.id} value={item.id}>
                  {item.property} · Unit {item.label}
                </option>
              ))}
            </select>
          </label>
          {options.value.units.some(item => item.id === unit) && (
            <BaselineUnit
              key={unit}
              unit={unit}
              options={options.value}
              refreshOptions={options.refresh}
            />
          )}
        </>
      )}
    </div>
  );
}

function BaselineUnit({
  unit,
  options,
  refreshOptions,
}: {
  unit: string;
  options: Awaited<ReturnType<typeof getAssignmentOptions>>;
  refreshOptions: () => void;
}) {
  const history = useResource(useCallback(() => getBaselines(unit), [unit]));
  const housing = useResource(landlordApi.state);
  const property = housing.value?.properties.find(item =>
    item.units.some(candidateUnit => candidateUnit.id === unit),
  );
  const action = useAction();
  const [draft, setDraft] = useState<BaselineDraft>();
  const [index, setIndex] = useState(0);
  const [review, setReview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [discarding, setDiscarding] = useState<BaselineDraft>();
  const [candidate, setCandidate] = useState<Asset>();
  const [template, setTemplate] = useState('');
  const slots =
    draft?.steps.flatMap(step =>
      Array.from({ length: step.count }, (_, slot) => ({ ...step, slot })),
    ) ?? [];
  const current = slots[index];
  const photo = draft?.photos.find(
    item => item.step_id === current?.id && item.slot === current?.slot,
  );
  const complete = Boolean(
    draft && draft.required > 0 && draft.progress === draft.required,
  );
  const editable = draft?.status === 'draft';
  const chooseSlot = (next: number) => {
    setIndex(next);
    setReview(false);
  };
  const loadDraft = (next: BaselineDraft) => {
    setDraft(next);
    chooseSlot(0);
  };
  const approve = () =>
    action.run(async () => {
      if (!draft || !complete) return;
      setDraft(await approveBaseline(draft));
      setReview(false);
      history.refresh();
    }, 'Baseline approved.');
  const capture = (camera: boolean) =>
    action.run(async () => {
      if (!draft || !current) return;
      const result = await (camera ? launchCamera : launchImageLibrary)({
        mediaType: 'photo',
        selectionLimit: 1,
      });
      if (result.errorCode)
        throw new Error(result.errorMessage || 'Unable to load a photo.');
      const asset = result.assets?.[0];
      if (asset) setCandidate(asset);
    });
  const savePhoto = (asset: Asset) =>
    action.run(async () => {
      if (!draft || !current) return;
      const next = await uploadBaseline(
        draft,
        current.id,
        current.slot,
        asset,
        () => {},
      );
      setDraft(next);
      setCandidate(undefined);
      const missing = slots.findIndex(
        step =>
          !next.photos.some(
            item => item.step_id === step.id && item.slot === step.slot,
          ),
      );
      if (missing >= 0) setIndex(missing);
    });
  return (
    <>
      <LoadState {...history} />
      <Feedback error={action.error} notice={action.notice} />
      {history.value && (
        <div className="dw-stack">
          <p>
            Baseline status <Badge value={history.value.status} />
          </p>
          {!editable && (
            <Section title="Start or resume a baseline">
              {property && (
                <Link href={tenancyPath(property.id, unit) + '/edit'}>
                  Rename, add or remove areas
                </Link>
              )}
              <div className="dw-actions">
                {history.value.drafts
                  .filter(item => item.status === 'draft')
                  .map(item => (
                    <div className="dw-actions" key={item.id}>
                      <Button
                        disabled={action.busy}
                        onClick={() =>
                          action.run(async () =>
                            loadDraft(await getBaselineDraft(item.id)),
                          )
                        }
                      >
                        Resume draft · {item.progress}/{item.required}
                      </Button>
                      <Button
                        danger
                        disabled={action.busy}
                        onClick={() => setDiscarding(item)}
                      >
                        Discard draft · {item.progress}/{item.required}
                      </Button>
                    </div>
                  ))}
              </div>
              <div className="dw-actions">
                <select
                  aria-label="Inspection area template"
                  value={template}
                  onChange={event => setTemplate(event.target.value)}
                >
                  <option value="">Choose a template</option>
                  {options.templates.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.name} · v{item.version}
                    </option>
                  ))}
                </select>
                <Button
                  primary
                  disabled={action.busy || !template}
                  onClick={() =>
                    action.run(async () =>
                      loadDraft(await createBaseline(unit, template)),
                    )
                  }
                >
                  Record baseline
                </Button>
                <Button
                  disabled={action.busy}
                  onClick={() =>
                    action.run(async () => {
                      const selected = options.units.find(item => item.id === unit);
                      const steps = selected?.configured_steps ?? options.default_steps;
                      const layout = (items: Step[]) => JSON.stringify(
                        items.map(({ id, room, instructions, count }) =>
                          [id, room.trim(), instructions.trim(), count],
                        ),
                      );
                      const currentLayout = layout(steps);
                      const existing = options.templates.find(
                        item => layout(item.steps) === currentLayout,
                      );
                      let templateId = existing?.id;
                      if (!templateId) {
                        const taken = new Set(options.templates.map(
                          item => item.name.toLowerCase(),
                        ));
                        const base = `${selected?.label ?? 'Unit'} areas`;
                        let name = base;
                        for (let n = 2; taken.has(name.toLowerCase()); n++)
                          name = `${base} (${n})`;
                        templateId = (await createTemplate(name, steps)).id;
                        refreshOptions();
                      }
                      loadDraft(await createBaseline(unit, templateId));
                    })
                  }
                >
                  Use this unit’s current areas
                </Button>
              </div>
            </Section>
          )}
          {draft && current && (
            <div className="dw-desktop-form dw-baseline-layout">
              <Section title="Required areas">
                <p>
                  {draft.progress} of {draft.required} photos saved
                </p>
                {editable && (
                  <Button danger disabled={action.busy} onClick={() => setDiscarding(draft)}>
                    Discard Draft
                  </Button>
                )}
                <div className="dw-stack-tight">
                  {slots.map((step, i) => (
                    <Button
                      key={step.id + ':' + step.slot}
                      aria-pressed={index === i}
                      disabled={action.busy}
                      onClick={() => chooseSlot(i)}
                    >
                      {step.room} · {step.slot + 1}/{step.count}
                      {draft.photos.some(
                        item =>
                          item.step_id === step.id && item.slot === step.slot,
                      )
                        ? ' · Saved'
                        : ''}
                    </Button>
                  ))}
                </div>
              </Section>
              <Section title={review ? 'Review baseline' : current.room}>
                {review ? (
                  <>
                    <div className="dw-photo-grid">
                      {draft.photos.map(item => (
                        <Evidence
                          key={item.id}
                          title={
                            draft.steps.find(step => step.id === item.step_id)
                              ?.room ?? 'Baseline photo'
                          }
                          url={baselinePhotoUrl(draft.id, item.id)}
                        />
                      ))}
                    </div>
                    <Button
                      primary
                      disabled={!complete || action.busy}
                      onClick={() =>
                        draft.expected_active_id
                          ? setConfirming(true)
                          : approve()
                      }
                    >
                      Approve and save baseline
                    </Button>
                  </>
                ) : (
                  <>
                    <p>
                      Photo {current.slot + 1} of {current.count}
                    </p>
                    {photo && (
                      <Evidence
                        title="Saved baseline photo"
                        url={baselinePhotoUrl(draft.id, photo.id)}
                      />
                    )}
                    {editable && (
                      <div className="dw-panel dw-actions">
                        <Button
                          primary
                          disabled={action.busy}
                          onClick={() => capture(false)}
                        >
                          Choose photo
                        </Button>
                        <Button
                          disabled={action.busy}
                          onClick={() => capture(true)}
                        >
                          Take photo
                        </Button>
                      </div>
                    )}
                  </>
                )}
                {editable && (
                  <Button
                    disabled={!complete || action.busy}
                    onClick={() => setReview(!review)}
                  >
                    {review ? 'Return to capture' : 'Review full baseline'}
                  </Button>
                )}
              </Section>
            </div>
          )}
          {history.value.versions.map(version => (
            <Section
              key={version.id}
              title={`${version.status} baseline · ${date(
                version.approved_at,
              )}`}
            >
              <div className="dw-photo-grid">
                {version.photos.map(item => (
                  <Evidence
                    key={item.id}
                    title="Approved baseline photo"
                    url={versionPhotoUrl(unit, version.id, item.id)}
                  />
                ))}
              </div>
            </Section>
          ))}
        </div>
      )}
      {confirming && (
        <Confirm
          title="Supersede the approved baseline?"
          message="The previous baseline and its evidence remain available in history."
          action="Supersede and approve"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            approve();
          }}
        />
      )}
      {candidate && draft && (
        <PhotoReview asset={candidate}
          remaining={draft.required - draft.progress}
          step={current?.room}
          onDiscard={() => setCandidate(undefined)}
          onAccept={savePhoto}
          saving={action.busy}
          error={action.error}
        />
      )}
      {discarding && (
        <Confirm
          title="Discard baseline draft?"
          message="This draft will be removed. Approved baselines stay in history."
          action="Discard Draft"
          danger
          onCancel={() => setDiscarding(undefined)}
          onConfirm={() => {
            const target = discarding;
            setDiscarding(undefined);
            action.run(async () => {
              await discardBaselineDraft(target);
              if (draft?.id === target.id) {
                setDraft(undefined);
                chooseSlot(0);
              }
              history.refresh();
            }, 'Draft discarded.');
          }}
        />
      )}
    </>
  );
}

export function TenantBaseline({ unit }: { unit: string }) {
  const baseline = useResource(
    useCallback(() => getApprovedBaseline(unit), [unit]),
  );
  return (
    <div className="dw-stack">
      <Title
        title="Move-in baseline"
        actions={
          <Link button href="/tenant/unit">
            Back to my unit
          </Link>
        }
      />
      <LoadState {...baseline} />
      {!baseline.busy && !baseline.error && !baseline.value && (
        <p>No approved baseline yet.</p>
      )}
      {baseline.value && (
        <Section title={`Approved ${date(baseline.value.approved_at)}`}>
          <div className="dw-photo-grid">
            {baseline.value.photos.map(item => (
              <Evidence
                key={item.id}
                title="Baseline photo"
                url={approvedBaselinePhotoUrl(
                  unit,
                  baseline.value!.id,
                  item.id,
                )}
              />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
