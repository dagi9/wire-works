import type { UnderlayRecord } from '../domain/objects';
import type { ImageDataLike } from './trace/contour';

/**
 * E27 — the reference image under the sketch.
 *
 * The maker drops a photo of the stone (or a drawing of the clasp) on the
 * canvas and measures the piece off it. The image is stored as a data URL
 * inside the document, at a **known scale**: `mmPerPx` says how many
 * millimetres one pixel measures, so the picture and the drawing agree.
 */

export const DEFAULT_UNDERLAY_MM_PER_PX = 0.1;
export const DEFAULT_UNDERLAY_OPACITY = 0.6;

/** Read a file from the disk as a data URL. */
export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
}

/** The natural pixel size of an image (its `ImageData` width and height). */
export function imagePixelSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || image.width, height: image.naturalHeight || image.height });
    image.onerror = () => reject(new Error('Could not read the image'));
    image.src = dataUrl;
  });
}

/** The pixels of an image, so the tracer can find the silhouette in it. */
export function imagePixels(dataUrl: string): Promise<ImageDataLike> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('The canvas has no 2D context');
        context.drawImage(image, 0, 0);
        const data = context.getImageData(0, 0, canvas.width, canvas.height);
        resolve({ width: data.width, height: data.height, data: data.data });
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    image.onerror = () => reject(new Error('Could not read the image'));
    image.src = dataUrl;
  });
}

/** The millimetre size of the underlay on the canvas. */
export function underlaySizeMm(underlay: UnderlayRecord): { widthMm: number; heightMm: number } {
  return {
    widthMm: (underlay.pixelWidth ?? 0) * underlay.mmPerPx,
    heightMm: (underlay.pixelHeight ?? 0) * underlay.mmPerPx
  };
}

/** A fresh underlay record for a picture the maker just placed. */
export function underlayRecordFor(
  dataUrl: string,
  pixelWidth: number,
  pixelHeight: number,
  originMm = { x: 0, y: 0 }
): UnderlayRecord {
  return {
    dataUrl,
    mmPerPx: DEFAULT_UNDERLAY_MM_PER_PX,
    opacity: DEFAULT_UNDERLAY_OPACITY,
    locked: false,
    originMm: { ...originMm },
    pixelWidth,
    pixelHeight
  };
}
