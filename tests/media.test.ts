import { describe, expect, it } from 'vitest';
import { cardKey, isPublicMediaKey, mediaUrl, remoteImage } from '@/lib/media';
import { normalizeForHash, reviewContentHash } from '@/lib/review-hash';

describe('media keys', () => {
  it('derives the card variant', () => {
    expect(cardKey('projects/a-b/01.webp')).toBe('projects/a-b/01-800.webp');
    expect(cardKey('projects/a-b/a-b-01-x1y2z3.jpg')).toBe('projects/a-b/a-b-01-x1y2z3-800.jpg');
  });

  it('only exposes project WebP files (JPEG fallback for old Safari)', () => {
    expect(isPublicMediaKey('projects/hotel-rabat/01.webp')).toBe(true);
    expect(isPublicMediaKey('projects/hotel-rabat/01-800.webp')).toBe(true);
    expect(isPublicMediaKey('projects/hotel-rabat/hotel-rabat-02-k3f9qa.jpg')).toBe(true);
    for (const bad of ['quotes/1/a.webp', 'projects/../quotes/a.webp', 'projects/a/b.png', 'projects/a/b.jpeg', 'projects/a/b.svg', 'projects/a/b/c.webp', '/projects/a/b.webp', 'projects/A/b.webp']) {
      expect(isPublicMediaKey(bad), bad).toBe(false);
    }
  });

  it('builds URLs and a responsive srcset', () => {
    expect(mediaUrl('https://media.ohproclim.com/', 'projects/a/01.webp')).toBe('https://media.ohproclim.com/projects/a/01.webp');
    const img = remoteImage('/media', 'projects/a/01.webp', 1200, 1600);
    expect(img.src).toBe('/media/projects/a/01-800.webp');
    // Cards are 4:3 crops: the card copy is 800 px WIDE, also for portrait photos.
    expect(img.srcset).toBe('/media/projects/a/01-800.webp 800w, /media/projects/a/01.webp 1200w');
    expect(remoteImage('/media', 'projects/a/02.webp', 1600, 900).srcset).toBe('/media/projects/a/02-800.webp 800w, /media/projects/a/02.webp 1600w');
    expect(remoteImage('/media', 'projects/a/03.webp', 600, 1600).srcset).toBe('/media/projects/a/03-800.webp 600w');
  });
});

describe('review content hash', () => {
  it('ignores case and extra spaces', async () => {
    expect(normalizeForHash('  Très   BIEN\n')).toBe('très bien');
    expect(await reviewContentHash('Ghita', 'Très  satisfaite !')).toBe(await reviewContentHash(' ghita', 'très satisfaite !'));
    expect(await reviewContentHash('Ghita', 'A')).not.toBe(await reviewContentHash('Ghita', 'B'));
  });
});
