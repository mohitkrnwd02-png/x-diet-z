/**
 * Resize and compress a food image data URL onto an offscreen HTML5 canvas
 * using a centered cover crop and JPEG quality 0.65 (~8–12 KB).
 */
export function compressThumbnailDataUrl(
  sourceDataUrl: string,
  size = 220,
  quality = 0.65
): Promise<string> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !sourceDataUrl) {
      resolve(sourceDataUrl);
      return;
    }

    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || size;
        const h = img.naturalHeight || img.height || size;
        const scale = Math.max(size / w, size / h);
        const drawWidth = w * scale;
        const drawHeight = h * scale;
        const offsetX = (size - drawWidth) / 2;
        const offsetY = (size - drawHeight) / 2;

        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(sourceDataUrl);
          return;
        }

        ctx.fillStyle = '#080808';
        ctx.fillRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);

        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed || sourceDataUrl);
      } catch {
        resolve(sourceDataUrl);
      }
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to load selected image.'));
    reader.readAsDataURL(file);
  });
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const ALLOWED_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i;
const BLOCKED_NON_IMAGE_EXTENSIONS = /\.(pdf|txt|csv|json|xml|html?|mp4|mov|avi|mp3|wav|zip|apk)$/i;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_DIMENSION_PX = 1600;

function drawSourceToCleanJpeg(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxDim = MAX_DIMENSION_PX,
  quality = 0.85
): string {
  const safeW = Math.max(1, width || 800);
  const safeH = Math.max(1, height || 800);
  let drawW = safeW;
  let drawH = safeH;

  if (safeW > maxDim || safeH > maxDim) {
    const ratio = Math.min(maxDim / safeW, maxDim / safeH);
    drawW = Math.max(1, Math.round(safeW * ratio));
    drawH = Math.max(1, Math.round(safeH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = drawW;
  canvas.height = drawH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image processor.');
  }

  ctx.fillStyle = '#080808';
  ctx.fillRect(0, 0, drawW, drawH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, drawW, drawH);

  const cleanDataUrl = canvas.toDataURL('image/jpeg', quality);
  if (!cleanDataUrl || !cleanDataUrl.startsWith('data:image/jpeg;base64,')) {
    throw new Error('Could not export processed JPEG image.');
  }
  return cleanDataUrl;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed.'));
    img.src = src;
  });
}

export function downscaleVideoFrameToJpeg(
  video: HTMLVideoElement,
  maxDim = MAX_DIMENSION_PX,
  quality = 0.85
): string {
  const width = video.videoWidth || 640;
  const height = video.videoHeight || 480;
  return drawSourceToCleanJpeg(video, width, height, maxDim, quality);
}

/**
 * Validates mobile & Android WebView image files (including empty MIME types from content:// pickers),
 * enforces max 15 MB size, downscales to max 1600px on an offscreen canvas, and exports clean
 * EXIF-stripped image/jpeg base64 data URL for Gemini meal analysis.
 */
export async function sanitizeAndStripExifImage(input: File | string): Promise<string> {
  if (input instanceof File) {
    if (input.size > MAX_IMAGE_BYTES) {
      throw new Error('Image file is too large. Maximum supported size is 15 MB.');
    }

    const mime = (input.type || '').toLowerCase().trim();
    const fileName = (input.name || '').trim();

    if (mime) {
      const isAllowedMime = ALLOWED_IMAGE_MIME_TYPES.has(mime) || mime.startsWith('image/');
      if (!isAllowedMime) {
        throw new Error('Unsupported file format. Please select a JPEG, PNG, WebP, or HEIC photo.');
      }
    } else if (fileName && BLOCKED_NON_IMAGE_EXTENSIONS.test(fileName) && !ALLOWED_IMAGE_EXTENSIONS.test(fileName)) {
      throw new Error('Unsupported file format. Please select a photo from your camera or gallery.');
    }

    if (typeof document === 'undefined') {
      return readImageFileAsDataUrl(input);
    }

    // Prefer fast object URL decode (avoids duplicating a 12MB base64 string in memory before resize)
    let objectUrl = '';
    try {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        objectUrl = URL.createObjectURL(input);
        const img = await loadImageElement(objectUrl);
        return drawSourceToCleanJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
      }
    } catch {
      // Fall through to FileReader data URL or createImageBitmap fallback
    } finally {
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke issues
        }
      }
    }

    try {
      const dataUrl = await readImageFileAsDataUrl(input);
      const img = await loadImageElement(dataUrl);
      return drawSourceToCleanJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
    } catch {
      // Final fallback via createImageBitmap when available (handles some mobile camera encodings)
      if (typeof createImageBitmap === 'function') {
        try {
          const bitmap = await createImageBitmap(input);
          try {
            return drawSourceToCleanJpeg(bitmap, bitmap.width, bitmap.height);
          } finally {
            bitmap.close?.();
          }
        } catch {
          // Fall through to decode error
        }
      }
      throw new Error('Could not decode this photo. Try taking a fresh photo or uploading a JPEG/PNG image.');
    }
  }

  // String data URL / image URL input
  const dataUrl = typeof input === 'string' ? input.trim() : '';
  if (!dataUrl) {
    throw new Error('No image data provided.');
  }
  if (typeof document === 'undefined') {
    return dataUrl;
  }

  try {
    const img = await loadImageElement(dataUrl);
    return drawSourceToCleanJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
  } catch {
    throw new Error('Could not decode the captured image. Please try again.');
  }
}
