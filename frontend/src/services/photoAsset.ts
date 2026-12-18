import type { Asset } from 'react-native-image-picker';

export type OrientedPhotoAsset = Asset & { rotation?: number };

export const PHOTO_MAX_SIDE = 1500;
export const PHOTO_JPEG_QUALITY = 0.85;
export const MAX_PHOTO_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_PHOTO_SOURCE_BYTES = 32 * 1024 * 1024;
export const MAX_PHOTO_SOURCE_PIXELS = 64_000_000;

// Keep the original representation until our platform compressor can apply
// orientation and resize it once. This also avoids the picker's base64 copy.
export const originalPhotoOptions = {
  mediaType: 'photo',
  assetRepresentationMode: 'current',
} as const;

export function jpegName(name?: string) {
  return (name?.replace(/\.[^.]+$/, '') || 'photo') + '.jpg';
}
