/**
 * Project photos live in the R2 bucket `ohproclim-media`.
 *
 * Key convention (migration script and admin upload):
 *   projects/<project-slug>/<name>.webp       full size, long side ≤ 1600 px
 *   projects/<project-slug>/<name>-800.webp   card size, width ≤ 800 px
 * WebP is preferred. Browsers that cannot encode WebP (older Safari) upload
 * JPEG instead, with the same naming and a .jpg extension.
 *
 * In production MEDIA_BASE_URL is the R2 public custom domain
 * (https://media.ohproclim.com). In local development it is "/media" and the
 * Worker serves objects from the local R2 emulator (src/pages/media/[...key].ts).
 */

export const CARD_WIDTH = 800;
export const FULL_WIDTH = 1600;

export function cardKey(key: string): string {
  return key.replace(/\.(webp|jpg)$/i, `-${CARD_WIDTH}.$1`);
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
  const cw = Math.min(width, CARD_WIDTH);
  return {
    src: mediaUrl(base, cardKey(key)),
    // A narrow photo's card copy is as wide as the full one: list it once (duplicate widths are invalid).
    srcset: cw < width ? `${mediaUrl(base, cardKey(key))} ${cw}w, ${mediaUrl(base, key)} ${width}w` : `${mediaUrl(base, cardKey(key))} ${cw}w`,
    width,
    height,
  };
}

/** Only keys under these prefixes may be served publicly. */
export function isPublicMediaKey(key: string): boolean {
  return /^projects\/[a-z0-9-]+\/[a-z0-9-]+\.(webp|jpg)$/.test(key) && key.length <= 300;
}

/** Admin-only address of a project photo (private master copy, drafts included). */
export function adminMediaUrl(key: string): string {
  return mediaUrl('/api/admin/media', key);
}
