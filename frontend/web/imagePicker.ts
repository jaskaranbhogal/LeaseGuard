import type {
  Asset,
  CameraOptions,
  ImageLibraryOptions,
  ImagePickerResponse,
} from 'react-native-image-picker';
export async function validatePhoto(blob: Blob) {
  if (
    !['image/jpeg', 'image/png'].includes(blob.type) ||
    !blob.size ||
    blob.size > 8 * 1024 * 1024
  )
    throw new Error('Use a JPEG or PNG photo up to 8 MB.');
  const uri = URL.createObjectURL(blob);
  const image = new Image();
  try {
    image.src = uri;
    try {
      await image.decode();
    } catch {
      throw new Error(
        'This photo could not be decoded. Export it as JPEG or PNG and retry.',
      );
    }
    if (
      !image.naturalWidth ||
      image.naturalWidth * image.naturalHeight > 20000000
    )
      throw new Error('Photos must be no larger than 20 megapixels.');
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    image.src = '';
    URL.revokeObjectURL(uri);
  }
}
async function assetFrom(blob: Blob, fileName: string): Promise<Asset> {
  const dimensions = await validatePhoto(blob);
  const uri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Unable to read photo.'));
    reader.readAsDataURL(blob);
  });
  return { uri, type: blob.type, fileName, fileSize: blob.size, ...dimensions };
}
export function launchImageLibrary(
  options: ImageLibraryOptions,
): Promise<ImagePickerResponse> {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Choose photos');
    const heading = document.createElement('h2');
    heading.textContent = 'Choose photos';
    const label = document.createElement('label');
    label.textContent = 'JPEG or PNG photos, up to 8 MB each';
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('aria-label', 'Select JPEG or PNG photos');
    input.accept = 'image/jpeg,image/png';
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
            const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
            const jpeg =
              bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
            const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
              (value, index) => bytes[index] === value,
            );
            if (!jpeg && !png)
              throw new Error(
                'Use a JPEG or PNG photo. Export HEIC/HEIF photos as JPEG, or use Take Photo.',
              );
            // iOS can report an empty/nonstandard MIME type after photo export.
            // Canonicalize only formats verified by their bytes, then decode.
            assets.push(
              await assetFrom(
                file.slice(0, file.size, jpeg ? 'image/jpeg' : 'image/png'),
                file.name,
              ),
            );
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
      captured: Blob | undefined,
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
    const capture = button('Capture photo', () => {
      if (!video.videoWidth) {
        message.textContent = 'Camera is still starting. Try again.';
        return;
      }
      const canvas = document.createElement('canvas');
      const scale = Math.min(
        1,
        2560 / Math.max(video.videoWidth, video.videoHeight),
      );
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas
        .getContext('2d')!
        .drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        blob => {
          if (!blob || closed) return;
          captured = blob;
          previewUrl = URL.createObjectURL(blob);
          preview.src = previewUrl;
          preview.hidden = false;
          video.hidden = true;
          capture.hidden = true;
          retake.hidden = false;
          confirm.hidden = false;
          stop();
        },
        'image/jpeg',
        0.85,
      );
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
    const confirm = button('Use photo', () => {
      if (captured)
        assetFrom(captured, 'camera.jpg').then(
          asset => finish({ assets: [asset] }),
          e => {
            message.textContent = e.message;
          },
        );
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
