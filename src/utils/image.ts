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

/**
 * Restricts meal photo uploads strictly to image/jpeg, image/png, and image/webp
 * with max 8 MB size, and draws onto offscreen canvas to strip EXIF metadata.
 */
export async function sanitizeAndStripExifImage(input: File | string): Promise<string> {
  if (input instanceof File) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(input.type)) {
      throw new Error('Invalid image type. Please upload a JPEG, PNG, or WebP image.');
    }
    if (input.size > 8 * 1024 * 1024) {
      throw new Error('Image file is too large. Maximum size is 8 MB.');
    }
  }

  const dataUrl = input instanceof File ? await readImageFileAsDataUrl(input) : input;

  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !dataUrl) {
      resolve(dataUrl);
      return;
    }

    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 800;
        const h = img.naturalHeight || img.height || 800;
        const maxDim = 1200;
        let drawW = w;
        let drawH = h;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          drawW = Math.round(w * ratio);
          drawH = Math.round(h * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = drawW;
        canvas.height = drawH;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.fillStyle = '#080808';
        ctx.fillRect(0, 0, drawW, drawH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, drawW, drawH);

        const cleanDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve(cleanDataUrl || dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
