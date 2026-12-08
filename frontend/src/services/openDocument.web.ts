import { authorizedFetch } from './api.web';
import { documentsApiPath } from './documentService';
import { navigateWeb } from '../navigation/browserLocation.web';

export async function fetchPdf(id: string, signal?: AbortSignal) {
  const response = await authorizedFetch(
    documentsApiPath + encodeURIComponent(id) + '/',
    { signal },
  );
  if (
    !response.ok ||
    !response.headers.get('Content-Type')?.startsWith('application/pdf')
  ) {
    throw new Error('The PDF is unavailable or you no longer have access.');
  }
  const blob = await response.blob();
  if (!blob.size || blob.size > 8 * 1024 * 1024)
    throw new Error('The PDF exceeds the supported size.');
  return blob;
}

export async function download(id: string, name: string) {
  const url = URL.createObjectURL(await fetchPdf(id));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

export async function openDocument(
  id: string,
  save: boolean,
  role: 'landlord' | 'tenant',
) {
  if (save) return download(id, 'Inspection report.pdf');
  navigateWeb(
    `/${role}/documents/report/${encodeURIComponent(id)}?compact=1`,
  );
}
