import { NativeModules } from 'react-native';
import { compressPhotoAsset } from '../src/services/photoCompression';

const original = NativeModules.LeaseGuardPhotoCompressor;
const compress = jest.fn();
const jpeg = {
  uri: 'file:///prepared.jpg', width: 1000, height: 1500, fileSize: 120000,
};

beforeEach(() => {
  compress.mockReset().mockResolvedValue(jpeg);
  NativeModules.LeaseGuardPhotoCompressor = { compress };
});

afterEach(() => {
  NativeModules.LeaseGuardPhotoCompressor = original;
});

it('reuses the native JPEG on retry and keeps capture metadata and review rotation', async () => {
  const originalPhoto = {
    uri: 'file:///capture.heic',
    fileName: 'capture.heic',
    width: 4000,
    height: 6000,
    fileSize: 10_000_000,
    timestamp: '2026-12-08T00:00:00.000Z',
    rotation: 90,
  };
  const output = await compressPhotoAsset(originalPhoto);
  expect(output).toEqual(expect.objectContaining({
    ...jpeg,
    fileName: 'capture.jpg',
    type: 'image/jpeg',
    timestamp: originalPhoto.timestamp,
    rotation: 90,
  }));
  expect(await compressPhotoAsset(originalPhoto)).toBe(output);
  expect(compress).toHaveBeenCalledTimes(1);
});

it('rejects remote and invalid photos and permits a retry after a decoder error', async () => {
  await expect(compressPhotoAsset({ uri: 'https://example.invalid/photo.jpg' }))
    .rejects.toThrow('Choose or capture a valid photo');
  expect(compress).not.toHaveBeenCalled();

  const selected = { uri: 'file:///corrupt.jpg' };
  compress.mockRejectedValueOnce(new Error('This photo could not be decoded.'));
  await expect(compressPhotoAsset(selected)).rejects.toThrow('could not be decoded');
  await expect(compressPhotoAsset(selected)).resolves.toMatchObject(jpeg);
  expect(compress).toHaveBeenCalledTimes(2);
});
