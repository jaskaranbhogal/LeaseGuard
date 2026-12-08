import { themedStyles, useLayout } from '../../theme/ThemeProvider';
import EvidenceImage from '../../components/EvidenceImage';
import { originalPhotoOptions } from '../../services/photoAsset';
import StateCard from '../../components/StateCard';
import ScreenTitle from '../../components/ScreenTitle';
import PhotoTile from '../../components/PhotoTile';
import { View } from 'react-native';
import EvidenceNotes from '../../components/EvidenceNotes';
import ProgressBar from '../../components/ProgressBar';
import React, { useCallback, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { ChoiceList } from '../../components/ChoiceList';
import { typography } from '../../theme/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  launchCamera,
  launchImageLibrary,
  type Asset,
} from 'react-native-image-picker';
import type { LandlordStackParamList } from '../../navigation/types';
import Button from '../../components/Button';
import ActionButton from '../../components/ActionButton';
import { useLandlordDemo } from '../../context/LandlordDemoContext';
import PhotoReview from '../../components/PhotoReview';
import {
  createTemplate,
  getAssignmentOptions,
  type AssignmentOptions,
} from '../../services/guidedInspectionService';
import {
  saveBaselineNote,
  approveBaseline,
  baselinePhotoUrl,
  createBaseline,
  discardBaselineDraft,
  getBaselineDraft,
  getBaselines,
  uploadBaseline,
  versionPhotoUrl,
  type BaselineDraft,
  type BaselineHistory,
} from '../../services/baselineService';

export default function MoveInBaselineScreen({
  navigation,
  route,
}: NativeStackScreenProps<LandlordStackParamList, 'MoveInBaseline'>) {
  const styles = useStyles();
  const layout = useLayout();
  const [options, setOptions] = useState<AssignmentOptions>();
  const [unit, setUnit] = useState('');
  const { properties } = useLandlordDemo();
  const property = properties.find(item =>
    item.units.some(candidate => candidate.id === unit),
  );
  const [history, setHistory] = useState<BaselineHistory>();
  const [draft, setDraft] = useState<BaselineDraft>();
  const [asset, setAsset] = useState<Asset>();
  const [retryAsset, setRetryAsset] = useState<Asset>();
  const [index, setIndex] = useState(0);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useFocusEffect(
    useCallback(() => {
      getAssignmentOptions()
        .then(async o => {
          setOptions(o);
          if (route.params?.unitId) await selectUnit(route.params.unitId);
        })
        .catch(e => setError(e.message));
    }, [route.params?.unitId]),
  );
  async function selectUnit(id: string) {
    // Clear the previous unit before the request; a failed request must never
    // leave another unit's draft available for capture or approval.
    setUnit(id);
    setDraft(undefined);
    setHistory(undefined);
    setReview(false);
    setIndex(0);
    setAsset(undefined);
    setRetryAsset(undefined);
    setHistory(await getBaselines(id));
  }
  const slots =
    draft?.steps.flatMap(s =>
      Array.from({ length: s.count }, (_, slot) => ({ ...s, slot })),
    ) || [];
  const step = slots[index];
  const saved = draft?.photos.find(
    p => p.step_id === step?.id && p.slot === step?.slot,
  );
  async function pick(camera: boolean) {
    const result = await (camera ? launchCamera : launchImageLibrary)({
      ...originalPhotoOptions,
      selectionLimit: 1,
    });
    if (result.errorCode)
      throw new Error(
        result.errorMessage || 'Check camera/gallery permissions.',
      );
    if (result.assets?.[0]) setAsset(result.assets[0]);
  }
  async function accept(selected: Asset | undefined) {
    if (!draft || !step || !selected) return;
    setAsset(undefined);
    setRetryAsset(selected);
    setProgress(0);
    await run(async () => {
      setDraft(
        await uploadBaseline(draft, step.id, step.slot, selected, setProgress),
      );
      setRetryAsset(undefined);
      setIndex(i => Math.min(i + 1, slots.length - 1));
    });
  }
  async function approve() {
    if (!draft) return;
    await run(async () => {
      setDraft(await approveBaseline(draft));
      setHistory(await getBaselines(unit));
      setReview(false);
    });
  }
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        testID={Platform.OS === 'web' ? 'web-baseline-scroll' : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={layout.content}
      >
        <ScreenTitle
          title="Move-in baselines"
          subtitle="Photograph each area before the tenant moves in. Every inspection is compared against these photos."
          onBack={() => {
            if (!busy) navigation.goBack();
          }}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh units"
              disabled={busy}
              hitSlop={8}
              onPress={() =>
                run(async () => {
                  setOptions(await getAssignmentOptions());
                })
              }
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
        {!options && !error && (
          <StateCard title="Loading units and baselines…" loading />
        )}
        <Text style={styles.label}>Property and unit</Text>
        {!!options?.units.length && (
          <ChoiceList
            options={options.units.map(u => ({
              key: u.id,
              label: `${u.property} · ${u.label}${unit === u.id ? ' ✓' : ''}`,
            }))}
            selected={unit}
            disabled={busy}
            onSelect={id => run(() => selectUnit(id))}
          />
        )}
        {history && (
          <View style={layout.card}>
            <Text style={layout.body}>Baseline status: {history.status}</Text>
            {history.active_id && (
              <Text style={layout.body}>
                Replacing this baseline requires explicit confirmation. All
                previous evidence is preserved.
              </Text>
            )}
            {history.drafts.map(d => (
              <Button
                key={d.id}
                title={`Resume draft · ${d.progress}/${d.required}`}
                disabled={busy}
                onPress={() =>
                  run(async () => {
                    setDraft(await getBaselineDraft(d.id));
                    setIndex(0);
                    setReview(false);
                  })
                }
              />
            ))}
            {(!draft || draft.status === 'reviewed') && (
              <>
                {property && (
                  <ActionButton
                    title="Rename, add or remove areas"
                    variant="link"
                    disabled={busy}
                    onPress={() => navigation.navigate('EditUnit', {
                      propertyId: property.id,
                      unitId: unit,
                    })}
                  />
                )}
                <Text style={layout.body}>
                  Create Move-In Baseline — select a saved template
                </Text>
                {options?.templates.map(t => (
                  <Button
                    key={t.id}
                    title={`${t.name} · v${t.version}`}
                    disabled={busy}
                    onPress={() =>
                      run(async () =>
                        setDraft(await createBaseline(unit, t.id)),
                      )
                    }
                  />
                ))}
                <Button
                  title="Create standard five-room template"
                  disabled={busy}
                  onPress={() =>
                    run(async () => {
                      if (!options) return;
                      const t = await createTemplate(
                        'Move-in five-room layout',
                        options.units.find(u => u.id === unit)
                          ?.configured_steps || options.default_steps,
                      );
                      setOptions(await getAssignmentOptions());
                      setDraft(await createBaseline(unit, t.id));
                    })
                  }
                />
              </>
            )}
          </View>
        )}
        {Platform.OS === 'web' && draft && (
          <View testID="web-baseline-areas" style={layout.card}>
            <Text accessibilityRole="header" style={layout.sectionTitle}>
              Required areas
            </Text>
            <Text style={layout.muted}>
              {draft.progress} of {draft.required} photos saved
            </Text>
            {draft.steps.map(area => {
              const firstIndex = slots.findIndex(slot => slot.id === area.id);
              const count = draft.photos.filter(
                photo => photo.step_id === area.id && photo.state === 'ready',
              ).length;
              return (
                <Pressable
                  key={area.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: step?.id === area.id && !review }}
                  disabled={busy || firstIndex < 0}
                  onPress={() => {
                    setIndex(firstIndex);
                    setRetryAsset(undefined);
                    setReview(false);
                  }}
                >
                  <Text style={layout.body}>{area.room}</Text>
                  <Text style={layout.muted}>{count} of {area.count} photos</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {draft && (
          <View
            testID={Platform.OS === 'web' ? 'web-baseline-capture' : undefined}
            style={layout.card}
          >
            <ProgressBar value={draft.progress / draft.required} />
            {draft.status === 'draft' && (
              <Button title="Discard Draft" disabled={busy}
                onPress={() => Alert.alert('Discard baseline draft?',
                  'This draft will be removed. Approved baselines stay in history.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Discard Draft', style: 'destructive', onPress: () => {
                      run(async () => {
                        await discardBaselineDraft(draft);
                        setDraft(undefined);
                        setAsset(undefined);
                        setRetryAsset(undefined);
                        setReview(false);
                        setHistory(await getBaselines(unit));
                      });
                    } },
                  ])}
              />
            )}
            <Text style={layout.body}>
              {draft.status} · {draft.progress}/{draft.required} photos securely
              saved
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh saved draft"
              disabled={busy}
              hitSlop={8}
              style={styles.linkRow}
              onPress={() =>
                run(async () => setDraft(await getBaselineDraft(draft.id)))
              }
            >
              <Text style={[styles.link, busy && styles.dim]}>
                Refresh saved draft
              </Text>
            </Pressable>
            {step && !review && (
              <>
                <Text style={styles.title}>
                  {index + 1}. {step.room} · Photo {step.slot + 1}
                </Text>
                <Text style={layout.body}>{step.instructions}</Text>
                {saved && (
                  <EvidenceImage
                    accessibilityLabel="Saved baseline photo"
                    style={styles.photo}
                    source={{ uri: baselinePhotoUrl(draft.id, saved.id) }}
                  />
                )}
                {saved && (
                  <EvidenceNotes
                    notes={saved.notes}
                    busy={busy}
                    baseline
                    onSave={
                      draft.status === 'draft'
                        ? (note, kind) =>
                            run(async () =>
                              setDraft(
                                await saveBaselineNote(
                                  draft,
                                  saved.id,
                                  note,
                                  kind,
                                ),
                              ),
                            )
                        : undefined
                    }
                  />
                )}
                {busy && (
                  <Text style={layout.body}>
                    {progress === 0
                      ? 'Uploading photo…'
                      : progress < 100
                      ? `Transferring ${progress}%`
                      : 'Waiting for secure storage confirmation…'}
                  </Text>
                )}
                {draft.status === 'draft' && (
                  <View style={styles.stack}>
                    <Button
                      title={saved ? 'Replace with camera photo' : 'Take photo'}
                      disabled={busy}
                      onPress={() => run(() => pick(true))}
                    />
                    <Button
                      title="Choose from gallery"
                      variant="outline"
                      disabled={busy}
                      onPress={() => run(() => pick(false))}
                    />
                    {retryAsset && (
                      <Button
                        title="Retry same photo"
                        disabled={busy}
                        onPress={() => accept(retryAsset)}
                      />
                    )}
                  </View>
                )}
                <View style={styles.row}>
                  <Button
                    style={styles.half}
                    title="Previous"
                    variant="outline"
                    disabled={busy || index === 0}
                    onPress={() => {
                      setIndex(index - 1);
                      setRetryAsset(undefined);
                    }}
                  />
                  <Button
                    style={styles.half}
                    title="Next"
                    variant="outline"
                    disabled={busy || index === slots.length - 1}
                    onPress={() => {
                      setIndex(index + 1);
                      setRetryAsset(undefined);
                    }}
                  />
                </View>
              </>
            )}
            {review &&
              draft.photos.map(p => (
                <EvidenceNotes key={p.id} notes={p.notes} />
              ))}
            {!!draft.uploads.length && (
              <Text style={layout.body}>
                Recover interrupted uploads by selecting the same photo after
                the 90-second lease expires.
              </Text>
            )}
            {!draft.history.some(h => h.action === 'baseline-approved') && (
              <Button
                title={review ? 'Return to capture' : 'Review full baseline'}
                disabled={busy || draft.progress !== draft.required}
                onPress={() => setReview(!review)}
              />
            )}
            {review && (
              <>
                <View style={styles.reviewGrid}>
                  {draft.photos.map(p => (
                    <PhotoTile
                      key={p.id}
                      style={styles.reviewTile}
                      area={
                        draft.steps.find(s => s.id === p.step_id)?.room ||
                        p.step_id
                      }
                      uri={baselinePhotoUrl(draft.id, p.id)}
                      placeholder="Saved evidence"
                      onRetake={
                        draft.status === 'draft'
                          ? () => {
                              setIndex(
                                slots.findIndex(
                                  s => s.id === p.step_id && s.slot === p.slot,
                                ),
                              );
                              setReview(false);
                            }
                          : undefined
                      }
                    />
                  ))}
                </View>
                <Button
                  title="Approve and Save Baseline"
                  disabled={busy}
                  onPress={() => {
                    if (draft.expected_active_id)
                      Alert.alert(
                        'Supersede approved baseline?',
                        'This creates a new version and preserves the previous baseline and analyses.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Supersede and approve', onPress: approve },
                        ],
                      );
                    else approve();
                  }}
                />
              </>
            )}
          </View>
        )}
        {history?.versions.map(v => (
          <View key={v.id} style={layout.card}>
            <Text style={layout.body}>
              {v.status} baseline · {new Date(v.approved_at).toLocaleString()} ·{' '}
              {v.source}
            </Text>
            {v.photos.map(p => (
              <View key={p.id}>
                <EvidenceNotes notes={p.notes} />
                <EvidenceImage
                  key={p.id}
                  accessibilityLabel={`${v.status} baseline evidence`}
                  style={styles.photo}
                  source={{ uri: versionPhotoUrl(unit, v.id, p.id) }}
                />
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
      <PhotoReview
        asset={asset}
        remaining={Math.max(0, (draft?.required || 0) - (draft?.progress || 0))}
        onDiscard={() => setAsset(undefined)}
        onAccept={accept}
      />
    </SafeAreaView>
  );
}
const useStyles = themedStyles((colors, layout) => StyleSheet.create({
  reviewTile: { width: '47%', minWidth: 130, flexGrow: 1 },
  reviewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  root: { flex: 1, backgroundColor: colors.background },
  title: { ...layout.sectionTitle },
  photo: {
    width: '100%',
    height: 260,
    resizeMode: 'cover',
    borderRadius: 14,
    backgroundColor: colors.readOnly,
  },
  label: { fontSize: 13, fontWeight: typography.semibold, color: colors.muted },
  link: { fontSize: 14, fontWeight: typography.semibold, color: colors.brand },
  linkRow: { alignSelf: 'flex-end' },
  dim: { opacity: 0.6 },
  stack: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
}));
