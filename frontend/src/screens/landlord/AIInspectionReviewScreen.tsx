import { DocumentActions } from '../../components/InspectionDocuments';
import { themedStyles, useLayout } from '../../theme/ThemeProvider';
import EvidenceImage from '../../components/EvidenceImage';
import StateCard from '../../components/StateCard';
import StatusBadge from '../../components/StatusBadge';
import ScreenTitle from '../../components/ScreenTitle';
import { typography } from '../../theme/typography';
import EvidenceNotes from '../../components/EvidenceNotes';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import Button from '../../components/Button';
import GuidedRecords from '../../components/GuidedRecords';
import LiveComparisonPanel from '../../components/LiveComparisonPanel';
import {
  comparisonPhotoUrl,
  getGuided,
  guidedAction,
  guidedPhotoUrl,
  GuidedInspection,
} from '../../services/guidedInspectionService';
export default function AIInspectionReviewScreen({
  route,
  navigation,
}: NativeStackScreenProps<LandlordStackParamList, 'AIInspectionReview'>) {
  const styles = useStyles();
  const layout = useLayout();
  const id = route.params?.inspectionId;
  const [record, setRecord] = useState<GuidedInspection>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sharedNotes, setSharedNotes] = useState('');
  const [reason, setReason] = useState('');
  const [maintenance, setMaintenance] = useState('');
  const refresh = useCallback(async () => {
    if (id) {
      try {
        setRecord(await getGuided(id));
        setError('');
      } catch (e) {
        setError((e as Error).message);
      }
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );
  async function action(name: string, data = {}) {
    if (!record || busy) return;
    setBusy(true);
    setError('');
    try {
      setRecord(await guidedAction(record, name, data));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={layout.content}
      >
        <ScreenTitle
          title={id ? 'AI review' : 'Inspection review'}
          subtitle={record ? `${record.property} • ${record.unit}` : undefined}
          onBack={() => {
            if (!busy) navigation.goBack();
          }}
          right={
            id ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh inspection"
                disabled={busy}
                onPress={refresh}
                hitSlop={8}
              >
                <Text style={[styles.link, busy && styles.dim]}>Refresh</Text>
              </Pressable>
            ) : undefined
          }
        />
        {!!error && (
          <Text style={layout.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        {!id ? (
          <>
            <GuidedRecords
              onOpen={inspectionId => navigation.setParams({ inspectionId })}
            />
            <Text style={layout.body}>Standalone photo comparison</Text>
            <LiveComparisonPanel />
          </>
        ) : (
          <>
            {record && (
              <>
                <View style={styles.summary}>
                  <View style={styles.summaryHead}>
                    <Text style={styles.summaryTitle}>
                      {record.inspection_type} inspection
                    </Text>
                    <StatusBadge status={record.status} />
                  </View>
                  <Text style={styles.meta}>
                    Due {new Date(record.due_at).toLocaleDateString()} •{' '}
                    {record.progress}/{record.required} photos
                  </Text>
                  {!record.baseline_available && (
                    <Text style={styles.warn}>
                      No compatible approved baseline. Review manually.
                    </Text>
                  )}
                </View>
                {!record.photos.length && (
                  <StateCard
                    title="Waiting for photo evidence"
                    message="The tenant's saved photos will appear here. AI analysis is available after submission and requires your explicit request."
                  />
                )}
                {record.photos.map(p => {
                  const previous = record.baseline_photos.find(
                    b => b.step_id === p.step_id && b.slot === p.slot,
                  );
                  const comparisons = record.comparisons.filter(
                    c => c.photo_id === p.id,
                  );
                  return (
                    <View key={p.id} style={styles.card}>
                      <Text style={styles.title}>
                        {record.steps.find(s => s.id === p.step_id)?.room} ·{' '}
                        {p.slot + 1}
                      </Text>
                      <View style={styles.pair}>
                        {previous && (
                          <View style={styles.half}>
                            <Text style={styles.caption}>
                              Approved baseline
                            </Text>
                            <EvidenceImage
                              accessibilityLabel="Approved baseline photo"
                              style={styles.photo}
                              source={{
                                uri: guidedPhotoUrl(
                                  record.id,
                                  previous.id,
                                  true,
                                ),
                              }}
                            />
                          </View>
                        )}
                        <View style={styles.half}>
                          <Text style={styles.caption}>Current evidence</Text>
                          <EvidenceImage
                            accessibilityLabel="Current inspection photo"
                            style={styles.photo}
                            source={{ uri: guidedPhotoUrl(record.id, p.id) }}
                          />
                        </View>
                      </View>
                      {previous && <EvidenceNotes notes={previous.notes} />}
                      <EvidenceNotes notes={p.notes} />
                      {previous && record.status === 'submitted' && (
                        <Button
                          title="Analyze with Gemini"
                          disabled={busy}
                          onPress={() => action('compare', { photo_id: p.id })}
                        />
                      )}
                      {comparisons.map(c => (
                        <View key={c.id} style={styles.inner}>
                          <Text style={styles.kicker}>
                            AI advisory · Human review required · {c.status}
                          </Text>
                          <Text style={styles.summaryText}>
                            {c.result?.summary ||
                              'Analysis pending. Refresh to recover its result.'}
                          </Text>
                          <EvidenceNotes notes={c.baseline_notes} />
                          <EvidenceNotes notes={c.current_notes} />
                          {c.result && (
                            <View style={styles.assessment}>
                              <Text style={layout.body}>
                                AI photo-quality assessment:{' '}
                                {c.result.photo_quality || 'Unknown'}
                              </Text>
                              <Text style={layout.body}>
                                Same-area assessment:{' '}
                                {c.result.same_area === true
                                  ? 'Likely same area'
                                  : c.result.same_area === false
                                  ? 'Different area'
                                  : 'Uncertain'}
                              </Text>
                              <Text style={layout.body}>
                                Classification:{' '}
                                {c.result.analysis_status === 'unavailable'
                                  ? 'Unavailable · manual review required'
                                  : c.result.classification}
                              </Text>
                              <Text style={layout.body}>
                                Severity: {c.result.severity || 'Not assessed'}{' '}
                                · Confidence: {c.result.confidence}
                              </Text>
                              {!!c.result.obstructed_areas && (
                                <Text style={layout.body}>
                                  Obstructions / retake guidance:{' '}
                                  {c.result.obstructed_areas}
                                </Text>
                              )}
                            </View>
                          )}
                          {c.baseline_photo_id && c.current_photo_id && (
                            <View style={styles.pair}>
                              <View style={styles.half}>
                                <Text style={layout.body}>
                                  Baseline used for this analysis
                                </Text>
                                <EvidenceImage
                                  accessibilityLabel="Analyzed baseline"
                                  style={styles.photo}
                                  source={{
                                    uri: comparisonPhotoUrl(
                                      record.id,
                                      c.baseline_photo_id,
                                      c.id,
                                    ),
                                  }}
                                />
                              </View>
                              <View style={styles.half}>
                                <Text style={layout.body}>
                                  Current photo used for this analysis
                                </Text>
                                <EvidenceImage
                                  accessibilityLabel="Analyzed current photo"
                                  style={styles.photo}
                                  source={{
                                    uri: comparisonPhotoUrl(
                                      record.id,
                                      c.current_photo_id,
                                      c.id,
                                    ),
                                  }}
                                />
                              </View>
                            </View>
                          )}
                          {c.status === 'pending' &&
                            record.status === 'submitted' && (
                              <Button
                                title="Recover pending analysis"
                                disabled={busy}
                                onPress={() =>
                                  action('compare', { photo_id: c.photo_id })
                                }
                              />
                            )}
                          {c.result && (
                            <>
                              {c.result.findings.map(
                                (finding, findingIndex) => {
                                  const status =
                                    c.finding_decisions?.[findingIndex] ??
                                    c.decision;
                                  return (
                                    <View
                                      key={findingIndex}
                                      style={styles.finding}
                                    >
                                      <Text style={styles.findingText}>
                                        {finding.description} ·{' '}
                                        {finding.classification}
                                      </Text>
                                      <Text style={styles.meta}>
                                        Finding decision:{' '}
                                        {status || 'Awaiting review'}
                                      </Text>
                                      <View style={styles.chips}>
                                        {(record.status === 'submitted' ||
                                          status === 'confirmed') &&
                                          (record.status === 'submitted'
                                            ? [
                                                'confirmed',
                                                'dismissed',
                                                'manual-review',
                                                ...(status === 'confirmed'
                                                  ? ['resolved']
                                                  : []),
                                              ]
                                            : ['resolved']
                                          ).map(decision => (
                                            <Chip
                                              key={decision}
                                              title={`Finding ${
                                                findingIndex + 1
                                              }: ${decision}`}
                                              disabled={busy}
                                              onPress={() =>
                                                action('decision', {
                                                  comparison_id: c.id,
                                                  finding_index: findingIndex,
                                                  decision,
                                                })
                                              }
                                            />
                                          ))}
                                      </View>
                                    </View>
                                  );
                                },
                              )}
                            </>
                          )}
                          <Text style={styles.meta}>
                            Pair decision:{' '}
                            {c.decision ||
                              (c.finding_decisions?.every(d => d) &&
                              c.finding_decisions.length
                                ? 'See individual finding decisions'
                                : 'Awaiting review')}
                          </Text>
                          {c.decision === 'confirmed' &&
                            c.status === 'completed' && (
                              <Button
                                title="Mark resolved"
                                disabled={busy}
                                onPress={() =>
                                  action('decision', {
                                    comparison_id: c.id,
                                    decision: 'resolved',
                                  })
                                }
                              />
                            )}
                          {record.status === 'submitted' &&
                            c.status === 'completed' && (
                              <>
                                <View style={styles.chips}>
                                  {[
                                    'confirmed',
                                    'dismissed',
                                    'manual-review',
                                  ].map(decision => (
                                    <Chip
                                      key={decision}
                                      title={decision}
                                      disabled={busy}
                                      onPress={() =>
                                        action('decision', {
                                          comparison_id: c.id,
                                          decision,
                                        })
                                      }
                                    />
                                  ))}
                                </View>
                                {c.decision === 'confirmed' && (
                                  <>
                                    <TextInput
                                      style={layout.input}
                                      accessibilityLabel="Submitted maintenance request ID"
                                      placeholder="Submitted maintenance request ID"
                                      value={maintenance}
                                      onChangeText={setMaintenance}
                                    />
                                    <Button
                                      title="Link maintenance follow-up"
                                      disabled={busy || !maintenance}
                                      onPress={() =>
                                        action('maintenance', {
                                          comparison_id: c.id,
                                          maintenance_id: maintenance,
                                        })
                                      }
                                    />
                                  </>
                                )}
                              </>
                            )}
                          {!!c.maintenance_id && (
                            <Button
                              title="Open linked maintenance"
                              onPress={() =>
                                navigation.navigate('SavedMaintenanceDetail', {
                                  requestId: c.maintenance_id!,
                                })
                              }
                            />
                          )}
                        </View>
                      ))}
                    </View>
                  );
                })}
                {record.comparisons
                  .filter(c => !record.photos.some(p => p.id === c.photo_id))
                  .map(c => (
                    <View key={c.id} style={styles.card}>
                      <Text style={styles.title}>
                        Historical analysis · replaced evidence
                      </Text>
                      <Text style={layout.body}>
                        {c.result?.summary || 'Analysis pending'} ·{' '}
                        {c.decision || 'Awaiting human review'}
                      </Text>
                      {c.baseline_photo_id && c.current_photo_id && (
                        <View style={styles.pair}>
                          <View style={styles.half}>
                            <Text style={layout.body}>Baseline used</Text>
                            <EvidenceImage
                              style={styles.photo}
                              source={{
                                uri: comparisonPhotoUrl(
                                  record.id,
                                  c.baseline_photo_id,
                                  c.id,
                                ),
                              }}
                            />
                          </View>
                          <View style={styles.half}>
                            <Text style={layout.body}>Previous evidence</Text>
                            <EvidenceImage
                              style={styles.photo}
                              source={{
                                uri: comparisonPhotoUrl(
                                  record.id,
                                  c.current_photo_id,
                                  c.id,
                                ),
                              }}
                            />
                          </View>
                        </View>
                      )}
                      <View style={styles.chips}>
                        {record.status === 'submitted' &&
                          c.status === 'completed' &&
                          ['confirmed', 'dismissed', 'manual-review'].map(
                            decision => (
                              <Chip
                                key={decision}
                                title={`Historical: ${decision}`}
                                disabled={busy}
                                onPress={() =>
                                  action('decision', {
                                    comparison_id: c.id,
                                    decision,
                                  })
                                }
                              />
                            ),
                          )}
                      </View>
                    </View>
                  ))}
                {record.inspection_type === 'move-in' &&
                  ['submitted', 'reviewed'].includes(record.status) && (
                    <Button
                      title="Approve move-in baseline"
                      disabled={busy}
                      onPress={() => {
                        if (
                          record.active_baseline_id &&
                          record.baseline_source_id !== record.id
                        )
                          Alert.alert(
                            'Supersede approved baseline?',
                            'The previous baseline and all historical analyses will be preserved.',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Supersede and approve',
                                onPress: () =>
                                  action('approve-baseline', {
                                    supersedes: record.active_baseline_id,
                                  }),
                              },
                            ],
                          );
                        else action('approve-baseline');
                      }}
                    />
                  )}
                {record.status === 'submitted' && (
                  <>
                    <TextInput
                      style={layout.input}
                      accessibilityLabel="Retake reason"
                      placeholder="Clarification or retake instructions"
                      value={reason}
                      onChangeText={setReason}
                    />
                    <Button
                      title="Request retake"
                      variant="outline"
                      disabled={busy || !reason.trim()}
                      onPress={() => action('retake', { reason })}
                    />
                  </>
                )}
                {record.has_report && <DocumentActions id={record.id} />}
                {!record.has_report &&
                  ['submitted', 'reviewed'].includes(record.status) && (
                    <>
                      {record.report_failed && (
                        <Text style={layout.error}>
                          The PDF could not be saved. Retry finalization.
                        </Text>
                      )}
                      {!record.report_pending && (
                        <TextInput
                          style={layout.input}
                          multiline
                          maxLength={2000}
                          accessibilityLabel="Notes shared with tenant"
                          placeholder="Notes shared with tenant"
                          value={sharedNotes}
                          onChangeText={setSharedNotes}
                        />
                      )}
                      <Button
                        title={
                          busy
                            ? 'Saving inspection report…'
                            : 'Finalize and save report'
                        }
                        disabled={busy}
                        onPress={() =>
                          action('finalize', { shared_notes: sharedNotes })
                        }
                      />
                    </>
                  )}
                {record.history.some(event => event.reason) && (
                  <View style={styles.card}>
                    <Text style={styles.title}>Retake notes</Text>
                    {record.history
                      .filter(event => event.reason)
                      .map((event, index) => (
                        <Text key={`${event.at}-${index}`} style={styles.meta}>
                          {event.reason}
                        </Text>
                      ))}
                  </View>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
function Chip({
  title,
  disabled,
  onPress,
}: {
  title: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        (pressed || disabled) && styles.dim,
      ]}
    >
      <Text style={styles.chipText}>{title}</Text>
    </Pressable>
  );
}
const useStyles = themedStyles((colors, layout) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  title: { ...layout.sectionTitle },
  card: { ...layout.card, gap: 10 },
  inner: {
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  assessment: { ...layout.notice, gap: 4 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexGrow: 1, flexBasis: 130, minWidth: 0, gap: 6 },
  photo: {
    width: '100%',
    aspectRatio: 1,
    resizeMode: 'cover',
    borderRadius: 12,
    backgroundColor: colors.readOnly,
  },
  caption: { fontSize: 12, color: colors.muted },
  link: { fontSize: 14, fontWeight: typography.semibold, color: colors.brand },
  dim: { opacity: 0.6 },
  summary: {
    ...layout.card,
    gap: 6,
    borderColor: colors.brandSoftBorder,
    backgroundColor: colors.brandSoft,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryTitle: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: typography.semibold,
    color: colors.ink,
    textTransform: 'capitalize',
  },
  summaryText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  kicker: {
    fontSize: 11,
    fontWeight: typography.semibold,
    letterSpacing: 0.4,
    color: colors.successText,
    textTransform: 'uppercase',
  },
  meta: { fontSize: 13, lineHeight: 19, color: colors.muted },
  warn: { fontSize: 13, lineHeight: 19, color: colors.warnText },
  finding: {
    gap: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  findingText: { fontSize: 14, lineHeight: 20, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.white,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: typography.semibold,
    color: colors.brand,
  },
}));
