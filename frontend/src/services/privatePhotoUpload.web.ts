import { jpegName, type OrientedPhotoAsset } from './photoAsset';
import { ApiError, authorizedFetch } from './api.web';
import { compressedPhotoBlob } from './photoCompression.web';

export async function privatePhotoUpload<T>(
  path: string,
  asset: OrientedPhotoAsset,
  fields: Record<string, string>,
  resultKey: string,
  progress: (value: number) => void,
): Promise<T> {
  const form = new FormData();
  form.append('photo', await compressedPhotoBlob(asset), jpegName(asset.fileName));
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
