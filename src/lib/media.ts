/**
 * Project photos live in the R2 bucket `ohproclim-media`.
 *
 * Key convention (used by the migration script and, later, the admin upload):
 *   projects/<project-slug>/<name>.webp       full size, long side ≤ 1600 px
 *   projects/<project-slug>/<name>-800.webp   card size, long side ≤ 800 px
 *
 * In production MEDIA_BASE_URL is the R2 public custom domain
 * (https://media.ohproclim.com). In local development it is "/media" and the
 * Worker serves objects from the local R2 emulator (src/pages/media/[...key].ts).
 */

export const CARD_WIDTH = 800;
export const FULL_WIDTH = 1600;

export function cardKey(key: string): string {
  return key.replace(/\.webp$/i, `-${CARD_WIDTH}.webp`);
}

export function mediaUrl(base: string, key: string): string {
  const b = base.replace(/\/+$/, '');
  const k = key.split('/').map(encodeURIComponent).join('/');
  return `${b}/${k}`;
}

export interface RemoteImage {
  src: string;
  srcset: string;
  width: number;
  height: number;
}

/** Responsive <img> attributes for a stored photo (card + full variants). */
export function remoteImage(base: string, key: string, width: number, height: number): RemoteImage {
  const scale = Math.min(1, CARD_WIDTH / Math.max(width, height));
  const cw = Math.round(width * scale);
  return {
    src: mediaUrl(base, cardKey(key)),
    srcset: `${mediaUrl(base, cardKey(key))} ${cw}w, ${mediaUrl(base, key)} ${width}w`,
    width,
    height,
  };
}

/** Only keys under these prefixes may be served publicly. */
export function isPublicMediaKey(key: string): boolean {
  return /^projects\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/.test(key);
}
