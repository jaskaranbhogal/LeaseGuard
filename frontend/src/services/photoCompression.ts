import { NativeModules } from 'react-native';
import {
  jpegName,
  MAX_PHOTO_SOURCE_BYTES,
  MAX_PHOTO_SOURCE_PIXELS,
  MAX_PHOTO_UPLOAD_BYTES,
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_SIDE,
  type OrientedPhotoAsset,
} from './photoAsset';

type CompressedFile = {
  uri: string;
  width: number;
  height: number;
  fileSize: number;
};
type Compressor = {
  compress(
    uri: string,
    maxSide: number,
    jpegQuality: number,
    maxSourceBytes: number,
    maxSourcePixels: number,
  ): Promise<CompressedFile>;
};

const pendingPhotos = new WeakMap<OrientedPhotoAsset, Promise<OrientedPhotoAsset>>();

export async function compressPhotoAsset(asset: OrientedPhotoAsset): Promise<OrientedPhotoAsset> {
  if (!asset.uri || !/^(file|content):\/\//.test(asset.uri)) {
    throw new Error('Choose or capture a valid photo.');
  }
  const previous = pendingPhotos.get(asset);
  if (previous) return previous;

  const compressor = NativeModules.LeaseGuardPhotoCompressor as Compressor | undefined;
  if (!compressor) throw new Error('Photo compression is unavailable in this app build.');
  const pending = compressor.compress(
    asset.uri, PHOTO_MAX_SIDE, PHOTO_JPEG_QUALITY, MAX_PHOTO_SOURCE_BYTES, MAX_PHOTO_SOURCE_PIXELS,
  ).then(file => {
    if (!file.uri || !file.fileSize || file.fileSize > MAX_PHOTO_UPLOAD_BYTES ||
        !file.width || !file.height || Math.max(file.width, file.height) > PHOTO_MAX_SIDE) {
      throw new Error('Unable to save this photo as a JPEG under 8 MB.');
    }
    return {
      ...asset,
      ...file,
      type: 'image/jpeg',
      fileName: jpegName(asset.fileName),
      base64: undefined,
    };
  });
  pendingPhotos.set(asset, pending);
  try {
    return await pending;
  } catch (error) {
    pendingPhotos.delete(asset);
    throw error;
  }
}
