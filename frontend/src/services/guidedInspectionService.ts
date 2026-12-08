import type { EvidenceNote } from '../components/EvidenceNotes';
import type { Asset } from 'react-native-image-picker';
import { API_BASE_URL, authPost, request } from './api';
import { privatePhotoUpload } from './privatePhotoUpload';
export type Step = {
  id: string;
  room: string;
  instructions: string;
  count: number;
};
export type Photo = {
  notes?: EvidenceNote[];
  id: string;
  step_id: string;
  slot: number;
  state: string;
};
export type GuidedInspection = {
  id: string;
  unit_id: string;
  unit: string;
  property: string;
  inspection_type: string;
  due_at: string;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  finding_count?: number;
  confirmed_finding_count?: number;
  has_comparison?: boolean;
  baseline_approved_at?: string | null;
  review_observations?: string;
  reviewer_name?: string;
  has_report?: boolean;
  report_failed?: boolean;
  report_pending?: boolean;
  shared_review_notes?: string;
  confirmed_findings?: { room: string; description: string }[];
  activity?: { action: string; at: string }[];
  status: string;
  overdue: boolean;
  upcoming: boolean;
  revision: number;
  progress: number;
  required: number;
  steps: Step[];
  photos: Photo[];
  uploads: Photo[];
  active_baseline_id?: string;
  baseline_source_id?: string;
  baseline_available: boolean;
  baseline_photos: Photo[];
  report_baseline_comparisons?: Record<string, {
    id: string;
    baseline_photo_id: string;
  }>;
  history: { action: string; at: string; reason?: string }[];
  comparisons: {
    id: string;
    photo_id: string;
    status: string;
    decision: string | null;
    finding_decisions?: (string | null)[];
    result: {
      photo_quality?: string;
      same_area?: boolean | null;
      obstructed_areas?: string | null;
      analysis_status?: string;
      summary: string;
      classification: string;
      severity: string | null;
      confidence: string;
      findings: { description?: string; classification?: string }[];
    } | null;
    maintenance_id?: string;
    baseline_notes?: EvidenceNote[];
    current_notes?: EvidenceNote[];
    baseline_photo_id?: string;
    current_photo_id?: string;
  }[];
};
export type AssignmentOptions = {
  units: {
    id: string;
    label: string;
    property: string;
    baseline_template_id?: string | null;
    configured_steps?: Step[];
    tenants: { id: string; label: string }[];
  }[];
  templates: {
    id: string;
    name: string;
    version: number;
    steps: Step[];
    editable?: boolean;
  }[];
  default_steps: Step[];
};
const root = '/guided-inspections/';
export const listGuided = (before?: string) =>
  request<{ inspections: GuidedInspection[]; next: string | null }>(
    root + (before ? `?before=${encodeURIComponent(before)}` : ''),
  );
export const getGuided = async (id: string) =>
  (await request<{ inspection: GuidedInspection }>(`${root}${id}/`)).inspection;
export const getAssignmentOptions = () =>
  request<AssignmentOptions>(root + 'options/');
export const createTemplate = (name: string, steps: Step[]) =>
  authPost<{ id: string }>(root + 'templates/', { name, steps });
export const createAssignment = async (data: object) =>
  (await authPost<{ inspection: GuidedInspection }>(root, data)).inspection;
export const guidedAction = async (
  record: GuidedInspection,
  action: string,
  data: object = {},
) =>
  (
    await authPost<{ inspection: GuidedInspection }>(
      `${root}${record.id}/${action}/`,
      { revision: record.revision, ...data },
    )
  ).inspection;
export const guidedPhotoUrl = (id: string, photo: string, baseline = false) =>
  `${API_BASE_URL}${root}${id}/photos/${photo}/${
    baseline ? '?baseline=1' : ''
  }`;
export const guidedNotifications = () =>
  request<{
    unread_count?: number;
    notifications: {
      id: string;
      inspection_id: string;
      maintenance_request_id?: string;
      message: string;
      read: boolean;
      created_at: string;
    }[];
  }>(root + 'notifications/?include_maintenance=1');
export const notificationCount = () =>
  request<{ unread_count: number }>(root + 'notifications/?include_maintenance=1&count_only=1');
export const readNotification = (id: string) =>
  authPost<{ unread_count: number }>(root + 'notifications/?include_maintenance=1', { id });
export function uploadGuided(
  record: GuidedInspection,
  step: string,
  slot: number,
  asset: Asset,
  progress: (n: number) => void,
): Promise<GuidedInspection> {
  return privatePhotoUpload(
    `${root}${record.id}/photos/`,
    asset,
    { step_id: step, slot: String(slot), revision: String(record.revision) },
    'inspection',
    progress,
  );
}

export const createGuidedMaintenance = (id: string, comparison_id: string) =>
  authPost<{ maintenance_id: string }>(`${root}${id}/maintenance-draft/`, {
    comparison_id,
  });

export const comparisonPhotoUrl = (
  id: string,
  photo: string,
  comparison: string,
) =>
  `${API_BASE_URL}${root}${id}/photos/${photo}/?comparison=${encodeURIComponent(
    comparison,
  )}`;
