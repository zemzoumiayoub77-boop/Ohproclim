/**
 * Guard for DECISIONS D1–D3: the public copy must not contain unverified
 * claims or client names. Scans every content/UI source file.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|astro)$/.test(f) ? [p] : [];
  });

const RULES: [string, RegExp][] = [
  ['7/7 availability', /7\s*j\s*\/\s*7|24\s*\/\s*7|7\s*days\s*a\s*week|7 أيام/i],
  ['response-time promise', /(sous|en moins de|within|under)\s+\d+\s*(h\b|heures?|hours?)/i],
  ['certification claim', /\bRGE\b|qualiclimafroid|certifi[ée]s?\b|certified/i],
  ['brand partnership', /partenaire agréé|authori[sz]ed (dealer|partner)|official partner/i],
  ['founding year / experience', /depuis\s+20\d\d|since\s+20\d\d|\d+\s*(ans|years)\s+d['’]?exp/i],
  ['customer count', /\d+\s*\+?\s*(clients|customers)\b/i],
  ['guaranteed savings', /économies?[^.]{0,30}garanti|guaranteed\s+savings/i],
  ['free quote', /devis\s+gratuit|free\s+quote|عرض سعر مجاني/i],
  ['client name', /marriott|m[ée]ridien|\baxa\b|lydec|hotel the view/i],
];

describe('no unverified claims in public copy', () => {
  // Code comments may legitimately quote a forbidden claim ("no free quote"), so they are stripped.
  const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
  const sources = files(ROOT).map((f) => [f.slice(ROOT.length + 1), stripComments(readFileSync(f, 'utf8'))] as const);

  it('scans the content files', () => {
    expect(sources.some(([f]) => f.startsWith('content/'))).toBe(true);
  });

  for (const [label, re] of RULES) {
    it(label, () => {
      const hits = sources.filter(([, text]) => re.test(text)).map(([f]) => f);
      expect(hits).toEqual([]);
    });
  }
});
