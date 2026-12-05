/** v4: illustrative images — data, import helper, production guard. */
import { describe, expect, it } from 'vitest';
import data from '@/content/illustrations.json';
import { cropBox, target } from '../scripts/import-illustration.mjs';
import { checkIllustrations } from '../scripts/check-production.mjs';

const services = ['installation-climatisation', 'maintenance-climatisation', 'reparation-climatisation', 'climatisation-residentielle', 'climatisation-commerciale', 'ventilation', 'pompe-a-chaleur'];

describe('illustrations.json', () => {
  it('has the hero, the company image and one image per service (incl. the draft heat pump), each with its own file', () => {
    expect(Object.keys(data.images).sort()).toEqual(['entreprise', 'hero', ...services.map((s) => `service-${s}`)].sort());
    const files = Object.values(data.images).map((i) => i.file);
    expect(new Set(files).size).toBe(files.length);
    for (const f of files) expect(f).toMatch(/^[a-z0-9-]+\.webp$/);
  });

  it('describes every image in French, Arabic and English, as an illustration', () => {
    for (const [k, i] of Object.entries(data.images)) {
      expect(i.alt.fr, k).toMatch(/image d’illustration/);
      expect(i.alt.ar, k).toMatch(/صورة توضيحية/);
      expect(i.alt.en, k).toMatch(/illustrative image/);
      expect(i.prompt.length, k).toBeGreaterThan(200);
      expect(i.position, k).toMatch(/^\d+% \d+%$/);
    }
  });

  it('prompts never ask for text, logos or a company name', () => {
    expect(data.style).toMatch(/no text/);
    expect(data.style).toMatch(/no logos/);
    for (const i of Object.values(data.images)) expect(i.prompt).not.toMatch(/O&H|PRO CLIM|ohproclim/i);
  });
});

describe('import-illustration', () => {
  it('crops from the centre to the ratio the page uses', () => {
    expect(target('hero').ratio).toBeCloseTo(16 / 9);
    expect(target('service-ventilation').ratio).toBeCloseTo(4 / 3);
    expect(cropBox(2000, 1000, 16 / 9)).toEqual({ left: 111, top: 0, width: 1778, height: 1000 });
    expect(cropBox(1024, 1024, 4 / 3)).toEqual({ left: 0, top: 128, width: 1024, height: 768 });
    expect(cropBox(1600, 1200, 4 / 3)).toEqual({ left: 0, top: 0, width: 1600, height: 1200 });
  });
});

describe('check-production', () => {
  it('refuses to go live while an illustrative image is missing', () => {
    expect(checkIllustrations([])).toEqual([]);
    expect(checkIllustrations(['hero: src/assets/illustrations/x.webp'])[0]).toMatch(/illustrative image missing: hero/);
  });
});
