import type { Asset } from 'react-native-image-picker';
import {
  jpegName,
  MAX_PHOTO_SOURCE_BYTES,
  MAX_PHOTO_SOURCE_PIXELS,
  MAX_PHOTO_UPLOAD_BYTES,
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_SIDE,
} from './photoAsset';

const preparedBlob = Symbol('prepared JPEG');
type PreparedAsset = Asset & { [preparedBlob]?: Blob };
type EncodedPhoto = { blob: Blob; width: number; height: number };
const pendingPhotos = new WeakMap<Asset, Promise<Blob>>();
const allowedFormats = 'Use a JPEG, PNG, or supported HEIC/HEIF photo.';

export async function photoMimeType(blob: Blob) {
  const bytes = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
    (value, index) => bytes[index] === value,
  )) return 'image/png';

  const header = new TextDecoder('latin1').decode(bytes);
  if (header.slice(4, 8) === 'ftyp') {
    const boxSize = new DataView(bytes.buffer).getUint32(0);
    const brands: string[] = (header.slice(8, 12) + header.slice(16, boxSize)).match(/.{4}/g) ?? [];
    if (!brands.includes('avif') && !brands.includes('avis') && brands.some(brand =>
      ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand),
    )) return 'image/heic';
  }
  return undefined;
}

export async function encodePhoto(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<EncodedPhoto> {
  if (!width || !height || width * height > MAX_PHOTO_SOURCE_PIXELS) {
    throw new Error('Choose a photo no larger than 64 megapixels.');
  }
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Unable to prepare this photo.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => {
      canvas.toBlob(resolve, 'image/jpeg', PHOTO_JPEG_QUALITY);
    });
    if (!blob?.size || blob.type !== 'image/jpeg' || blob.size > MAX_PHOTO_UPLOAD_BYTES) {
      throw new Error('Unable to save this photo as a JPEG under 8 MB.');
    }
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function compressFile(file: Blob): Promise<EncodedPhoto> {
  if (!file.size || file.size > MAX_PHOTO_SOURCE_BYTES) {
    throw new Error('Choose a photo up to 32 MB.');
  }
  const type = await photoMimeType(file);
  if (!type) throw new Error(allowedFormats);
  const url = URL.createObjectURL(file.slice(0, file.size, type));
  const image = new Image();
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error(type === 'image/heic'
        ? 'This HEIC/HEIF photo could not be decoded. Export it as JPEG or use Take Photo.'
        : 'This photo could not be decoded. Choose a valid JPEG or PNG.');
    }
    // The browser supplies EXIF-oriented dimensions and pixels to the canvas.
    return await encodePhoto(image, image.naturalWidth, image.naturalHeight);
  } finally {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

export async function photoAssetFromJpeg(
  photo: EncodedPhoto,
  fileName: string,
  timestamp?: string,
): Promise<PreparedAsset> {
  const { blob, width, height } = photo;
  const uri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unable to read this photo.'));
    reader.readAsDataURL(blob);
  });
  return {
    uri, width, height, timestamp,
    type: blob.type,
    fileName: jpegName(fileName),
    fileSize: blob.size,
    [preparedBlob]: blob,
  };
}

export async function photoAssetFromFile(file: File): Promise<Asset> {
  return photoAssetFromJpeg(await compressFile(file), file.name);
}

async function readLocalAsset(uri: string): Promise<Blob> {
  if (uri.startsWith('blob:')) {
    const response = await fetch(uri);
    if (response.ok) return response.blob();
  }
  // Decode picker data URLs without a fetch, including under connect-src CSP.
  const match = /^data:(image\/(?:jpe?g|png|heic|heif));base64,([A-Za-z0-9+/=]+)$/.exec(uri);
  if (match && match[2].length <= Math.ceil(MAX_PHOTO_SOURCE_BYTES / 3) * 4) {
    try {
      const bytes = Uint8Array.from(atob(match[2]), character => character.charCodeAt(0));
      return new Blob([bytes], { type: match[1] });
    } catch {
      throw new Error('This photo could not be decoded.');
    }
  }
  throw new Error('Choose or capture a valid photo up to 32 MB.');
}

export async function compressedPhotoBlob(asset: PreparedAsset): Promise<Blob> {
  if (!asset.uri) throw new Error('Choose or capture a valid photo.');
  if (asset[preparedBlob]) return asset[preparedBlob];
  const previous = pendingPhotos.get(asset);
  if (previous) return previous;
  const pending = readLocalAsset(asset.uri).then(compressFile).then(photo => photo.blob);
  pendingPhotos.set(asset, pending);
  try {
    return await pending;
  } catch (error) {
    pendingPhotos.delete(asset);
    throw error;
  }
}
