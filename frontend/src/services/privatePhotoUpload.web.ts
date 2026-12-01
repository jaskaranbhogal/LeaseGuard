import type { Asset } from 'react-native-image-picker';
import { API_BASE_URL, ApiError, authorizationHeaders } from './api.web';
export async function assetBlob(asset: Asset): Promise<Blob> {
  if (!asset.uri || !/^(blob:|data:image\/)/.test(asset.uri))
    throw new ApiError('Choose or capture a valid photo.');
  const blob = await (await fetch(asset.uri)).blob();
  if (
    !['image/jpeg', 'image/png'].includes(blob.type) ||
    !blob.size ||
    blob.size > 8 * 1024 * 1024
  )
    throw new ApiError('Use a JPEG or PNG photo up to 8 MB.');
  return blob;
}
export async function privatePhotoUpload<T>(
  path: string,
  asset: Asset,
  fields: Record<string, string>,
  resultKey: string,
  progress: (value: number) => void,
): Promise<T> {
  const form = new FormData();
  form.append('photo', await assetBlob(asset), asset.fileName || 'photo.jpg');
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  const headers = await authorizationHeaders();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API_BASE_URL + path);
    xhr.timeout = 120000;
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = e => {
      if (e.lengthComputable)
        progress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => {
      let data;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        reject(
          new ApiError('Unexpected upload response. Refresh before retrying.'),
        );
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300 && data[resultKey])
        resolve(data[resultKey]);
      else
        reject(
          new ApiError(data.detail || 'Photo could not be saved.', xhr.status),
        );
    };
    xhr.onerror = xhr.ontimeout = () =>
      reject(
        new ApiError(
          'Upload interrupted. Refresh; retry the same photo after 90 seconds if needed.',
        ),
      );
    xhr.send(form);
  });
}
