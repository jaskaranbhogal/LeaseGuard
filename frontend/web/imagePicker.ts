import type {
  Asset,
  CameraOptions,
  ImageLibraryOptions,
  ImagePickerResponse,
} from 'react-native-image-picker';
import {
  encodePhoto,
  photoAssetFromFile,
  photoAssetFromJpeg,
} from '../src/services/photoCompression.web';

export function launchImageLibrary(
  options: ImageLibraryOptions,
): Promise<ImagePickerResponse> {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Choose photos');
    const heading = document.createElement('h2');
    heading.textContent = 'Choose photos';
    const label = document.createElement('label');
    label.textContent = 'JPEG, PNG or supported HEIC/HEIF photos, up to 32 MB each';
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('aria-label', 'Select photos');
    input.accept = 'image/jpeg,image/png,image/heic,image/heif,.heic,.heif';
    input.multiple = (options.selectionLimit || 1) > 1;
    let closed = false;
    const finish = (result: ImagePickerResponse) => {
      if (closed) return;
      closed = true;
      window.removeEventListener('pagehide', cancel);
      dialog.close();
      dialog.remove();
      resolve(result);
    };
    const cancel = () => finish({ didCancel: true });
    input.onchange = async () => {
      if (!input.files?.length) return;
      input.disabled = true;
      try {
        const assets: Asset[] = [];
        // Decode one file at a time; parallel full-resolution decodes can exhaust
        // mobile Safari's image memory when a photo and screenshot are selected.
        for (const file of Array.from(input.files).slice(
          0,
          options.selectionLimit || 1,
        )) {
          try {
            assets.push(await photoAssetFromFile(file));
            if (closed) return;
          } catch (error) {
            throw new Error(`${file.name}: ${(error as Error).message}`);
          }
        }
        finish({ assets });
      } catch (e) {
        finish({ errorCode: 'others', errorMessage: (e as Error).message });
      }
    };
    // Keep a visible chooser until selection/cancellation. Some browsers close
    // a programmatically opened hidden picker before asynchronous selection.
    label.append(input);
    const close = document.createElement('button');
    close.textContent = 'Cancel';
    close.onclick = cancel;
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      cancel();
    });
    window.addEventListener('pagehide', cancel);
    dialog.append(heading, label, close);
    document.body.append(dialog);
    dialog.showModal();
  });
}
export function launchCamera(
  _options: CameraOptions,
  signal?: AbortSignal,
): Promise<ImagePickerResponse> {
  if (signal?.aborted) return Promise.resolve({ didCancel: true });
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'dw-camera-dialog';
    dialog.setAttribute('aria-label', 'Take inspection photo');
    const heading = document.createElement('h2');
    heading.textContent = 'Take photo';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    const video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    const preview = document.createElement('img');
    preview.alt = 'Captured photo preview';
    preview.hidden = true;
    let stream: MediaStream | undefined,
      captured: Awaited<ReturnType<typeof encodePhoto>> | undefined,
      capturedAt: string | undefined,
      previewUrl: string | undefined,
      closed = false;
    const stop = () => {
      stream?.getTracks().forEach(t => t.stop());
      stream = undefined;
    };
    const finish = (result: ImagePickerResponse) => {
      if (closed) return;
      closed = true;
      stop();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      window.removeEventListener('pagehide', cancel);
      signal?.removeEventListener('abort', cancel);
      dialog.close();
      dialog.remove();
      resolve(result);
    };
    const cancel = () => finish({ didCancel: true });
    const button = (text: string, action: () => void) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.onclick = action;
      return b;
    };
    const capture = button('Capture photo', async () => {
      if (!video.videoWidth) {
        message.textContent = 'Camera is still starting. Try again.';
        return;
      }
      const timestamp = new Date().toISOString();
      capture.disabled = true;
      try {
        const photo = await encodePhoto(video, video.videoWidth, video.videoHeight);
        if (closed) return;
        captured = photo;
        capturedAt = timestamp;
        previewUrl = URL.createObjectURL(photo.blob);
        preview.src = previewUrl;
        preview.hidden = false;
        video.hidden = true;
        capture.hidden = true;
        retake.hidden = false;
        confirm.hidden = false;
        stop();
      } catch (e) {
        if (closed) return;
        message.textContent = (e as Error).message;
        capture.disabled = false;
      }
    });
    const start = async () => {
      capture.disabled = true;
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
          throw new Error(
            'Camera requires HTTPS (or localhost) and an available camera.',
          );
        const next = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (closed) {
          next.getTracks().forEach(t => t.stop());
          return;
        }
        stream = next;
        video.srcObject = stream;
        await video.play();
        message.textContent =
          'Frame the required area, then capture your photo.';
        capture.disabled = false;
      } catch (e) {
        stop();
        message.textContent =
          (e as Error).name === 'NotAllowedError'
            ? 'Camera permission denied. Allow camera access in browser settings and retry.'
            : (e as Error).message;
        capture.disabled = true;
      }
    };
    const retake = button('Retake', () => {
      captured = undefined;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = undefined;
      preview.hidden = true;
      video.hidden = false;
      capture.hidden = false;
      retake.hidden = true;
      confirm.hidden = true;
      start();
    });
    const confirm = button('Use photo', async () => {
      if (!captured) return;
      confirm.disabled = retake.disabled = true;
      try {
        const asset = await photoAssetFromJpeg(captured, 'camera.jpg', capturedAt);
        finish({ assets: [asset] });
      } catch (e) {
        if (closed) return;
        message.textContent = (e as Error).message;
        confirm.disabled = retake.disabled = false;
      }
    });
    retake.hidden = true;
    confirm.hidden = true;
    capture.disabled = true;
    const actions = document.createElement('div');
    actions.className = 'dw-camera-actions';
    capture.className = confirm.className = 'dw-camera-primary';
    actions.append(button('Cancel', cancel), retake, capture, confirm);
    dialog.append(heading, message, video, preview, actions);
    dialog.addEventListener('cancel', e => {
      e.preventDefault();
      cancel();
    });
    window.addEventListener('pagehide', cancel);
    signal?.addEventListener('abort', cancel, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    start();
  });
}
