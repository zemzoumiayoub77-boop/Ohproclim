/**
 * v4 illustrative images (AI-generated): data from
 * src/content/illustrations.json, files resized by scripts/build-images.mjs
 * under the names `illus-<key>`. They illustrate the company's trade and
 * services; they are never presented as real jobs (those are the projects).
 */
import data from '@/content/illustrations.json';
import manifest from '@/assets/images.json';
import type { Locale } from '@/i18n/config';

export type IllustrationKey = keyof typeof data.images;
export const ILLUSTRATIONS = data.images;

/** Manifest name of an illustration, or null when its file is not in the build yet. */
export function illustrationName(key: string): keyof typeof manifest.images | null {
  const name = `illus-${key}`;
  return name in manifest.images ? (name as keyof typeof manifest.images) : null;
}

export function illustrationAlt(key: string, locale: Locale): string {
  return (data.images as Record<string, { alt: Record<Locale, string> }>)[key]?.alt[locale] ?? '';
}

export function illustrationPosition(key: string): string {
  return (data.images as Record<string, { position?: string }>)[key]?.position ?? '50% 50%';
}
