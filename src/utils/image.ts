export async function compressCoverImage(
  file: File,
  maxDimension = 1200,
  quality = 0.85
): Promise<{ blob: Blob; filename: string }> {
  // Small GIFs keep animation / format intact
  if (file.type === 'image/gif' && file.size < 2 * 1024 * 1024) {
    return { blob: file, filename: file.name || 'cover.gif' };
  }

  const bitmap = await loadImageBitmap(file);
  const { width, height } = bitmap;

  let targetW = width;
  let targetH = height;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      targetW = maxDimension;
      targetH = Math.round((height / width) * maxDimension);
    } else {
      targetH = maxDimension;
      targetW = Math.round((width / height) * maxDimension);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { blob: file, filename: file.name || 'cover.jpg' };
  }

  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  if ('close' in bitmap && typeof bitmap.close === 'function') {
    bitmap.close();
  }

  const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
  if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size < file.size) {
    return { blob: webpBlob, filename: 'cover.webp' };
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (jpegBlob) {
    return { blob: jpegBlob, filename: 'cover.jpg' };
  }

  return { blob: file, filename: file.name || 'cover.jpg' };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mime, quality);
  });
}

export async function loadImageBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      try {
        return await createImageBitmap(file);
      } catch {
        // Fallback below
      }
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
