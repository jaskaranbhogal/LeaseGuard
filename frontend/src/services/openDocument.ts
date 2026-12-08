import { Linking } from 'react-native';
import { API_BASE_URL, request } from './api';
import { documentsApiPath } from './documentService';

export async function openDocument(
  id: string,
  download: boolean,
  _role: 'landlord' | 'tenant',
) {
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
