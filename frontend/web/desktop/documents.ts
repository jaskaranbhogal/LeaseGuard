import { request } from '../../src/services/api.web';

export const documentsApiPath = '/housing/documents/';
export type DocumentRow = {
  id: string;
  unit_id: string;
  unit: string;
  property: string;
  name: string;
  kind: 'lease' | 'condition-report' | 'inspection-report';
  inspection_id?: string | null;
  created_at: string;
};
type DocumentPage = { documents: DocumentRow[]; next: string | null };
export const listDocuments = (unit = '', before?: string) => {
  const query = new URLSearchParams();
  if (unit) query.set('unit', unit);
  if (before) query.set('before', before);
  return request<DocumentPage>(
    documentsApiPath + (query.size ? '?' + query : ''),
  );
};
