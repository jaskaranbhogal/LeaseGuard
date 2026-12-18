import type { Asset } from 'react-native-image-picker';
import { ApiError, authPost, request, authorizedFetch } from './api.web';
import { compressedPhotoBlob } from './photoCompression.web';

export type AIComparisonResult = {
  analysis_status: 'completed' | 'unavailable';
  requires_manual_review: boolean;
  photo_quality: string;
  same_area: boolean | null;
  change_detected: boolean;
  classification: 'none' | 'normal_wear' | 'damage';
  severity: 'low' | 'medium' | 'high' | null;
  confidence: 'low' | 'medium' | 'high';
  findings: Array<{
    description: string;
    classification: 'normal_wear' | 'damage';
    pre_existing_worsened: boolean;
  }>;
  summary: string;
};

export type Comparison = {
  id: string;
  room: string;
  area: string;
  created_at: string;
  retain_until: string;
  status: 'pending' | 'completed';
  result: AIComparisonResult | null;
  decision: 'confirmed' | 'dismissed' | 'resolved' | null;
};

export async function uploadComparison(
  baseline: Asset,
  current: Asset,
  room: string,
  area: string,
  notes = '',
): Promise<Comparison> {
  const form = new FormData();
  form.append('baseline', await compressedPhotoBlob(baseline), 'baseline.jpg');
  form.append('current', await compressedPhotoBlob(current), 'current.jpg');
  form.append('room', room.trim());
  form.append('area', area.trim());
  form.append('notes', notes.trim().slice(0, 1200));
  const response = await authorizedFetch('/inspections/compare/', {
    method: 'POST',
    body: form,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.comparison)
    throw new ApiError(
      data?.detail || 'Comparison unavailable. Refresh before retrying.',
      response.status,
    );
  return data.comparison;
}

export async function recentComparisons(): Promise<Comparison[]> {
  const result = await request<{ comparisons: Comparison[] }>(
    '/inspections/recent/',
  );
  return result.comparisons;
}

export async function setComparisonDecision(
  comparisonId: string,
  decision: 'confirmed' | 'dismissed' | 'resolved',
): Promise<Comparison> {
  const result = await authPost<{ comparison: Comparison }>(
    `/inspections/${encodeURIComponent(comparisonId)}/decision/`,
    { decision },
  );
  return result.comparison;
}
