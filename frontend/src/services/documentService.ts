import { API_BASE_URL, request } from './api';
import { Linking } from 'react-native';

export const documentsApiPath = '/housing/documents/';
export type DocumentRow = {
  id: string;
  unit_id: string;
  unit: string;
  property: string;
  name: string;
  kind: 'lease' | 'condition-report' | 'inspection-report';
  inspection_id?: string | null;
  inspection_date?: string | null;
  created_at: string;
};
type DocumentPage = { documents: DocumentRow[]; next: string | null };
export function listDocuments(unit = '', before?: string) {
  const params = [];
  if (unit) params.push('unit=' + encodeURIComponent(unit));
  if (before) params.push('before=' + encodeURIComponent(before));
  return request<DocumentPage>(
    documentsApiPath + (params.length ? '?' + params.join('&') : ''),
  );
}
export async function openDocument(id: string, download = false) {
  const { url } = await request<{ url: string }>(
    documentsApiPath +
      encodeURIComponent(id) +
      '/?open=1' +
      (download ? '&download=1' : ''),
  );
  if (!url.startsWith('/api/housing/document-open/'))
    throw new Error('Document link is unavailable.');
  await Linking.openURL(new URL(url, API_BASE_URL).href);
}
