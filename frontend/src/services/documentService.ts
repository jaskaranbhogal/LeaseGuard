import { request } from './api';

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
