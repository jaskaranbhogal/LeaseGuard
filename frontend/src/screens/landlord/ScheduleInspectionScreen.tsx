import DateField from '../../components/DateField';
import { themedStyles, useLayout } from '../../theme/ThemeProvider';
import Field from '../../components/Field';
import ScreenTitle from '../../components/ScreenTitle';
import { formatLocalDate, inspectionDateError } from '../../utils/landlordValidation';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { LandlordStackParamList } from '../../navigation/types';
import Button from '../../components/Button';
import { ChoiceChips, ChoiceList } from '../../components/ChoiceList';
import { typography } from '../../theme/typography';
import {
  AssignmentOptions,
  createAssignment,
  createTemplate,
  getAssignmentOptions,
  Step,
} from '../../services/guidedInspectionService';
export default function ScheduleInspectionScreen({
  navigation,
  route,
}: NativeStackScreenProps<LandlordStackParamList, 'ScheduleInspection'>) {
  const styles = useStyles();
  const layout = useLayout();
  const [options, setOptions] = useState<AssignmentOptions>();
  const [unitId, setUnitId] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [type, setType] = useState('move-in');
  const [due, setDue] = useState('');
  const [recurrence, setRecurrence] = useState(0);
  const [name, setName] = useState('Apartment inspection');
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [editing, setEditing] = useState(false);
  const key = useRef(
    `guided_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  );
  useEffect(() => {
    getAssignmentOptions()
      .then(o => {
        setOptions(o);
        const selected = o.units.find(u => u.id === route.params?.unitId);
        if (selected) {
          setUnitId(selected.id);
          setTenantId(selected.tenants[0]?.id || '');
          setTemplateId(selected.baseline_template_id || '');
        }
        setSteps(selected?.configured_steps || o.default_steps);
      })
      .catch(e => setError(e.message));
  }, [route.params?.unitId]);
  const unit = options?.units.find(u => u.id === unitId);
  async function saveTemplate() {
    setBusy(true);
    setError('');
    try {
      const t = await createTemplate(name, steps);
      setOptions(await getAssignmentOptions());
      setTemplateId(t.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function assign() {
    setBusy(true);
    setError('');
    try {
      const dateError = inspectionDateError(due);
      if (dateError) throw new Error(dateError);
      const saved = await createAssignment({
        unit_id: unitId,
        tenant_id: tenantId,
        template_id: templateId,
        inspection_type: type,
        due_at: new Date(`${due}T23:59:00`).toISOString(),
        recurrence_days: recurrence,
        idempotency_key: key.current,
      });
      navigation.navigate('AIInspectionReview', { inspectionId: saved.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const tenant = unit?.tenants.find(t => t.id === tenantId);
  const template = options?.templates.find(t => t.id === templateId);
  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={layout.content}
      >
        <ScreenTitle
          title={review ? 'Review assignment' : 'Schedule inspection'}
          subtitle={
            review
              ? 'Check the details before your tenant is notified.'
              : 'Pick the unit, tenant and layout, then set a due date.'
          }
          onBack={() => {
            if (busy) return;
            if (review) setReview(false);
            else navigation.goBack();
          }}
        />
        {!!error && (
          <Text style={layout.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        {review ? (
          <>
            <View style={[layout.card, styles.summary]}>
              <Row label="Unit" value={`${unit?.property} • ${unit?.label}`} />
              <Row label="Tenant" value={tenant?.label || ''} />
              <Row label="Type" value={TYPES[type] || type} />
              <Row label="Due" value={due} />
              <Row
                label="Repeats"
                value={recurrence ? `Every ${recurrence} days` : 'No'}
              />
              <Row
                label="Layout"
                value={template ? `${template.name} v${template.version}` : ''}
                last
              />
            </View>
            <Button
              title="Confirm assignment"
              disabled={busy}
              onPress={assign}
            />
            <Button
              title="Edit assignment"
              variant="outline"
              disabled={busy}
              onPress={() => setReview(false)}
            />
          </>
        ) : (
          <>
            <Section title="Unit">
              {!options?.units.length ? (
                <Text style={layout.muted}>
                  No units with a joined tenant yet. Invite a tenant from Edit
                  unit first.
                </Text>
              ) : (
                <ChoiceList
                  options={options.units.map(u => ({
                    key: u.id,
                    label: `${u.property} · ${u.label}`,
                  }))}
                  selected={unitId}
                  onSelect={id => {
                    const u = options.units.find(x => x.id === id);
                    setUnitId(id);
                    setTenantId('');
                    setTemplateId(u?.baseline_template_id || '');
                    setSteps(u?.configured_steps || options.default_steps);
                  }}
                />
              )}
            </Section>

            {!!unit && (
              <Section title="Tenant">
                {unit.tenants.length ? (
                  <ChoiceList
                    options={unit.tenants.map(t => ({
                      key: t.id,
                      label: t.label,
                    }))}
                    selected={tenantId}
                    onSelect={setTenantId}
                  />
                ) : (
                  <Text style={layout.muted}>
                    No joined tenant on this unit yet.
                  </Text>
                )}
              </Section>
            )}

            <Section title="Inspection type">
              <ChoiceChips
                options={Object.entries(TYPES).map(([typeKey, label]) => ({
                  key: typeKey,
                  label,
                }))}
                selected={type}
                onSelect={setType}
              />
            </Section>

            <DateField
              label="Due date"
              minimum={formatLocalDate(new Date())}
              value={due}
              onChangeText={setDue}
            />

            <Section title="Repeat">
              <ChoiceChips
                options={[0, 30, 90, 180, 365].map(n => ({
                  key: String(n),
                  label: n ? `Every ${n} days` : 'No recurrence',
                }))}
                selected={String(recurrence)}
                onSelect={n => setRecurrence(Number(n))}
              />
            </Section>

            <Section title="Area layout">
              {options?.templates.length ? (
                <ChoiceList
                  options={options.templates.map(t => ({
                    key: t.id,
                    label: `${t.name} v${t.version}`,
                    detail:
                      t.id === unit?.baseline_template_id
                        ? 'Matches this unit’s approved baseline'
                        : undefined,
                  }))}
                  selected={templateId}
                  onSelect={setTemplateId}
                />
              ) : (
                <Text style={layout.muted}>
                  No saved layouts yet. Create one below.
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: editing }}
                onPress={() => setEditing(v => !v)}
                hitSlop={8}
                style={styles.toggle}
              >
                <Text style={styles.link}>
                  {editing ? 'Hide new layout' : '+ Create a new layout'}
                </Text>
              </Pressable>
            </Section>

            {editing && (
              <View style={[layout.card, styles.editor]}>
                <Text style={layout.muted}>
                  Use the same layout for the baseline and future inspections.
                  Saved layouts never change; saving creates a new version.
                </Text>
                <Field
                  label="Template name"
                  value={name}
                  onChangeText={setName}
                />
                {steps.map((s, i) => (
                  <View key={i} style={styles.step}>
                    <View style={styles.stepHead}>
                      <Text style={styles.stepTitle}>{`Area ${i + 1}`}</Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove step ${i + 1}`}
                        onPress={() =>
                          setSteps(old => old.filter((_, j) => j !== i))
                        }
                        hitSlop={8}
                      >
                        <Text style={styles.remove}>Remove</Text>
                      </Pressable>
                    </View>
                    <Field
                      label={`Step ${i + 1} room`}
                      value={s.room}
                      onChangeText={room =>
                        setSteps(old =>
                          old.map((x, j) => (i === j ? { ...x, room } : x)),
                        )
                      }
                    />
                    <Field
                      label={`Step ${i + 1} instructions`}
                      multiline
                      value={s.instructions}
                      onChangeText={instructions =>
                        setSteps(old =>
                          old.map((x, j) =>
                            i === j ? { ...x, instructions } : x,
                          ),
                        )
                      }
                    />
                    <Field
                      label={`Step ${i + 1} photo count`}
                      keyboardType="number-pad"
                      value={String(s.count)}
                      onChangeText={count =>
                        setSteps(old =>
                          old.map((x, j) =>
                            i === j ? { ...x, count: Number(count) } : x,
                          ),
                        )
                      }
                    />
                  </View>
                ))}
                <Button
                  title="Add room step"
                  variant="outline"
                  disabled={steps.length >= 20}
                  onPress={() =>
                    setSteps(old => [
                      ...old,
                      {
                        id: `area-${Date.now()}`,
                        room: 'Additional room',
                        instructions: 'Include walls, floor and fixtures.',
                        count: 1,
                      },
                    ])
                  }
                />
                <Button
                  title="Save new template"
                  disabled={busy}
                  onPress={saveTemplate}
                />
              </View>
            )}

            <Button
              title="Review assignment"
              disabled={busy || !unitId || !tenantId || !templateId || !due}
              onPress={() => setReview(true)}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const TYPES: Record<string, string> = {
  'move-in': 'Move-in',
  periodic: 'Routine',
  'move-out': 'Move-out',
  'follow-up': 'Follow-up',
};

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Row({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={[styles.row, !last && styles.divider]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const useStyles = themedStyles((colors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  section: { gap: 8 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: typography.semibold,
    color: colors.muted,
  },
  toggle: { alignSelf: 'flex-start', paddingVertical: 4 },
  link: {
    fontSize: 14,
    fontWeight: typography.semibold,
    color: colors.brand,
  },
  editor: { gap: 14 },
  step: {
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  stepHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: typography.semibold,
    color: colors.ink,
  },
  remove: {
    fontSize: 13,
    fontWeight: typography.semibold,
    color: colors.error,
  },
  summary: { paddingVertical: 4, gap: 0 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 14,
    gap: 12,
  },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.divider },
  rowLabel: { fontSize: 13, color: colors.muted },
  rowValue: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: typography.medium,
    color: colors.ink,
    textAlign: 'right',
  },
}));
