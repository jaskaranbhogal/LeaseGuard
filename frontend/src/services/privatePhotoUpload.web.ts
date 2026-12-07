import type { Asset } from 'react-native-image-picker';
import type { OrientedPhotoAsset } from './photoAsset';
import { ApiError, authorizedFetch } from './api.web';
export async function assetBlob(asset: Asset): Promise<Blob> {
  if (!asset.uri || !/^(blob:|data:image\/)/.test(asset.uri))
    throw new ApiError('Choose or capture a valid photo.');
  // FileReader/camera assets are data URLs. Decode directly: fetch(data:) is
  // blocked by the production connect-src policy and would never reach upload.
  let blob: Blob;
  if (asset.uri.startsWith('data:')) {
    const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(
      asset.uri,
    );
    if (!match || match[2].length > 12 * 1024 * 1024)
      throw new ApiError('Use a JPEG or PNG photo up to 8 MB.');
    const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
    blob = new Blob([bytes], { type: match[1] });
  } else {
    blob = await (await fetch(asset.uri)).blob();
  }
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
  asset: OrientedPhotoAsset,
  fields: Record<string, string>,
  resultKey: string,
  progress: (value: number) => void,
): Promise<T> {
  const form = new FormData();
  form.append('photo', await assetBlob(asset), asset.fileName || 'photo.jpg');
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  if (asset.rotation) form.append('rotation', String(asset.rotation));
  const response = await authorizedFetch(path, {
    method: 'POST',
    body: form,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new ApiError(
      data?.detail || 'Photo could not be saved.',
      response.status,
      data?.code,
    );
  if (!data?.[resultKey])
    throw new ApiError('Unexpected upload response. Refresh before retrying.');
  progress(100);
  return data[resultKey];
}
