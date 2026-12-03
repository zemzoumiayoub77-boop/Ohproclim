/**
 * Browser-side photo preparation (runs on the visitor/admin device,
 * so it costs no Worker CPU time):
 *  - checks the format and the size of the original photo,
 *  - applies the camera orientation,
 *  - resizes to 1600 px on the long side (full) and 800 px wide (cards),
 *  - encodes WebP (JPEG on browsers that cannot encode WebP),
 *  - drops all metadata (GPS position, camera model...) by redrawing pixels.
 */
import { UPLOAD } from '@/lib/admin/project-input';

export interface ProcessedImage {
  full: Blob;
  card: Blob;
  width: number;
  height: number;
  ext: 'webp' | 'jpg';
}

const EXT_OK = /\.(jpe?g|png|webp|heic|heif)$/i;

export function checkPickedFile(file: File): string | null {
  const typeOk = file.type ? (UPLOAD.acceptedInput as readonly string[]).includes(file.type.toLowerCase()) : EXT_OK.test(file.name);
  if (!typeOk) return 'Format non accepté. Choisissez une photo JPEG, PNG, WebP ou HEIC (iPhone).';
  if (file.size > UPLOAD.maxInputBytes) return `Photo trop lourde (${Math.round(UPLOAD.maxInputBytes / 1024 / 1024)} Mo maximum).`;
  return null;
}

type Source = { image: CanvasImageSource; width: number; height: number; close: () => void };

async function decode(file: File): Promise<Source> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { image: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to <img> (e.g. HEIC on Safari) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Cette photo ne peut pas être lue par votre navigateur. Essayez une photo JPEG.');
  }
}

function fit(w: number, h: number, longSide: number) {
  const scale = Math.min(1, longSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function fitWidth(w: number, h: number, width: number) {
  const scale = Math.min(1, width / w);
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Votre navigateur ne permet pas de préparer la photo.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

/** Halves the size step by step (sharper result than one big reduction). */
function resize(src: Source, w: number, h: number): HTMLCanvasElement {
  let cur: { image: CanvasImageSource; width: number; height: number } = src;
  while (cur.width / 2 >= w && cur.height / 2 >= h) {
    const step = canvas(Math.round(cur.width / 2), Math.round(cur.height / 2));
    step.ctx.drawImage(cur.image, 0, 0, step.c.width, step.c.height);
    cur = { image: step.c, width: step.c.width, height: step.c.height };
  }
  const out = canvas(w, h);
  out.ctx.fillStyle = '#ffffff'; // transparent PNG areas become white, not black
  out.ctx.fillRect(0, 0, w, h);
  out.ctx.drawImage(cur.image, 0, 0, w, h);
  return out.c;
}

const toBlob = (c: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => c.toBlob(resolve, type, quality));

async function encode(c: HTMLCanvasElement, maxBytes: number, prefer: 'image/webp' | 'image/jpeg'): Promise<Blob> {
  let quality = 0.82;
  for (;;) {
    let blob = await toBlob(c, prefer, quality);
    if (!blob || blob.type !== prefer) blob = await toBlob(c, 'image/jpeg', quality); // no WebP encoder
    if (!blob) throw new Error('La compression de la photo a échoué.');
    if (blob.size <= maxBytes || quality <= 0.5) {
      if (blob.size > maxBytes) throw new Error('Photo trop détaillée pour être compressée. Essayez une autre photo.');
      return blob;
    }
    quality -= 0.1;
  }
}

export async function processImage(file: File): Promise<ProcessedImage> {
  const problem = checkPickedFile(file);
  if (problem) throw new Error(problem);
  const src = await decode(file);
  try {
    if (Math.max(src.width, src.height) < UPLOAD.minLongSide) {
      throw new Error(`Photo trop petite (${src.width} × ${src.height} px). Choisissez une photo d’au moins ${UPLOAD.minLongSide} px.`);
    }
    const f = fit(src.width, src.height, UPLOAD.fullLongSide);
    const fullCanvas = resize(src, f.width, f.height);
    const full = await encode(fullCanvas, UPLOAD.maxFullBytes, 'image/webp');
    const mime = full.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const k = fitWidth(f.width, f.height, UPLOAD.cardWidth);
    const card = await encode(resize({ image: fullCanvas, width: f.width, height: f.height, close: () => undefined }, k.width, k.height), UPLOAD.maxCardBytes, mime);
    if (card.type !== full.type) throw new Error('La compression de la photo a échoué.');
    return { full, card, width: f.width, height: f.height, ext: mime === 'image/webp' ? 'webp' : 'jpg' };
  } finally {
    src.close();
  }
}

/**
 * One compressed photo (long side ≤ 1600 px, WebP or JPEG, no metadata):
 * used for the optional photo of a quote request.
 */
export async function compressPhoto(file: File): Promise<{ blob: Blob; width: number; height: number; ext: 'webp' | 'jpg' }> {
  const problem = checkPickedFile(file);
  if (problem) throw new Error(problem);
  const src = await decode(file);
  try {
    if (Math.max(src.width, src.height) < UPLOAD.minLongSide) throw new Error('too-small');
    const f = fit(src.width, src.height, UPLOAD.fullLongSide);
    const blob = await encode(resize(src, f.width, f.height), UPLOAD.maxFullBytes, 'image/webp');
    return { blob, width: f.width, height: f.height, ext: blob.type === 'image/webp' ? 'webp' : 'jpg' };
  } finally {
    src.close();
  }
}
