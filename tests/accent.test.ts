import { describe, expect, it } from 'vitest';
import { splitAccent } from '@/lib/accent';

describe('splitAccent', () => {
  it('splits after the last comma', () => {
    expect(splitAccent('Le confort de vos espaces, installé avec soin.')).toEqual(['Le confort de vos espaces,', 'installé avec soin.']);
    expect(splitAccent('راحة فضاءاتكم، بتركيب متقن.')).toEqual(['راحة فضاءاتكم،', 'بتركيب متقن.']);
  });
  it('otherwise highlights the last word', () => {
    expect(splitAccent('Ce que disent nos clients')).toEqual(['Ce que disent nos', 'clients']);
    expect(splitAccent('Vos questions')).toEqual(['Vos', 'questions']);
  });
  it('keeps a very short last word with the previous one', () => {
    expect(splitAccent('Questions sur la pose')).toEqual(['Questions sur la', 'pose']);
    expect(splitAccent('Nos travaux en 3D')).toEqual(['Nos travaux', 'en 3D']);
  });
  it('never loses text', () => {
    for (const s of ['Un', 'A b c', 'Fin,', '  Espaces  ']) {
      const [a, b] = splitAccent(s);
      expect(`${a} ${b}`.replace(/\s+/g, ' ').trim()).toBe(s.trim().replace(/\s+/g, ' '));
    }
  });
});
