import { describe, expect, it } from 'vitest';
import {
  answerText,
  extractJson,
  invoicePrompt,
  parseTranslateInput,
  readImproved,
  readInvoiceDraft,
  readTranslation,
  translatePrompt,
} from '../src/lib/ai/assistant';

const TEXT = 'Facture pour Karim Alaoui, Tanger, tél 0612 34 56 78 : 2 climatiseurs 12000 BTU à 4 500 DH, pose et mise en service 1200 DH, tuyauterie 9000 au total pour 3 mètres';

describe('AI assistant: invoice draft', () => {
  it('reads JSON wrapped in words or code fences', () => {
    expect(extractJson('Voici :\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('pas de json')).toBeNull();
    expect(extractJson('{cassé')).toBeNull();
  });

  it('keeps only what the director wrote', () => {
    const raw = JSON.stringify({
      clientName: 'Karim Alaoui',
      clientPhone: '+212 612 34 56 78',
      clientAddress: 'Tanger',
      subject: 'Installation climatisation',
      lines: [
        { part: 'fournitures', description: 'Climatiseur split 12000 BTU', quantity: 2, unit: 'u', unitPrice: 4500 },
        { part: 'fournitures', description: 'Support mural', quantity: 2, unit: 'u', unitPrice: 350 }, // invented price
        { part: 'main_oeuvre', description: 'Pose et mise en service', quantity: 3, unit: 'forfait', unitPrice: 1200 },
        { part: 'fournitures', description: 'Tuyauterie cuivre', quantity: 3, unit: 'm', unitPrice: 3000 }, // 9000 / 3
        { part: 'fournitures', description: '', quantity: 1, unitPrice: 10 },
        'nonsense',
      ],
    });
    const d = readInvoiceDraft(raw, TEXT)!;
    expect(d.clientName).toBe('Karim Alaoui');
    expect(d.clientPhone).toBe('+212 612 34 56 78');
    expect(d.lines).toEqual([
      { part: 'fournitures', description: 'Climatiseur split 12000 BTU', quantity: '2', unit: 'u', unitPrice: '4500,00' },
      { part: 'fournitures', description: 'Support mural', quantity: '2', unit: 'u', unitPrice: '' },
      { part: 'main_oeuvre', description: 'Pose et mise en service', quantity: '1', unit: '', unitPrice: '1200,00' },
      { part: 'fournitures', description: 'Tuyauterie cuivre', quantity: '3', unit: 'm', unitPrice: '3000,00' },
    ]);
  });

  it('drops a phone number that is not in the text, and bad numbers', () => {
    const d = readInvoiceDraft(
      JSON.stringify({ clientPhone: '0699999999', lines: [{ part: 'x', description: 'Gaz R32', quantity: -4, unitPrice: 'abc' }] }),
      'recharge gaz R32',
    )!;
    expect(d.clientPhone).toBe('');
    expect(d.lines).toEqual([{ part: 'fournitures', description: 'Gaz R32', quantity: '1', unit: '', unitPrice: '' }]);
    expect(readInvoiceDraft('désolé', 'x')).toBeNull();
  });

  it('tells the model not to invent anything', () => {
    expect(invoicePrompt('x')[0]!.content).toMatch(/N’invente JAMAIS/);
  });
});

describe('AI assistant: translation and clean-up', () => {
  it('validates the fields to translate', () => {
    expect(parseTranslateInput({ lang: 'de', fields: { a: 'x' } })).toEqual({ ok: false, error: 'Langue inconnue.' });
    expect(parseTranslateInput({ lang: 'ar', fields: { a: '  ' } }).ok).toBe(false);
    expect(parseTranslateInput({ lang: 'ar', fields: { a: 'x'.repeat(5000) } }).ok).toBe(false);
    const ok = parseTranslateInput({ lang: 'en', fields: { title: ' Entretien ', 'bad key': 'x' } });
    expect(ok).toEqual({ ok: true, lang: 'en', fields: { title: 'Entretien' } });
    expect(translatePrompt({ title: 'Entretien' }, 'ar')[0]!.content).toMatch(/arabe standard/);
  });

  it('keeps only requested keys in the right script', () => {
    const fields = { title: 'Entretien', summary: 'Nettoyage des filtres' };
    expect(readTranslation('{"title":"صيانة","summary":"Cleaning","extra":"x"}', fields, 'ar')).toEqual({ title: 'صيانة' });
    expect(readTranslation('{"title":"Maintenance","summary":"تنظيف"}', fields, 'en')).toEqual({ title: 'Maintenance' });
    expect(readTranslation('no', fields, 'en')).toBeNull();
  });

  it('cleans the rewritten text', () => {
    expect(readImproved('« Installation soignée. »')).toBe('Installation soignée.');
    expect(readImproved('   ')).toBeNull();
  });

  it('finds the JSON after reasoning, an echoed example or fences', () => {
    const user = 'Ayoub Zemzoumi, Meknas, Climatiseur gainable puissance 36000btu 4000 DH, Cuivre 5/8 3/8 5m 2000 DH, Pose 1200 DH';
    const raw =
      '<think>Format {"clientName":"","lines":[]} … le client est {Ayoub}</think>\n```json\n' +
      JSON.stringify({
        clientName: 'Ayoub Zemzoumi',
        clientAddress: 'Meknès',
        lines: [
          { part: 'fournitures', description: 'Climatiseur gainable 36000 BTU', quantity: 1, unit: 'u', unitPrice: 4000 },
          { part: 'fournitures', description: 'Cuivre 5/8 - 3/8', quantity: 5, unit: 'm', unitPrice: 400 },
          { part: 'main_oeuvre', description: 'Pose', quantity: 1, unit: '', unitPrice: 1200 },
        ],
      }) +
      '\n```';
    const d = readInvoiceDraft(raw, user)!;
    expect(d.clientName).toBe('Ayoub Zemzoumi');
    expect(d.lines.map((l) => l.unitPrice)).toEqual(['4000,00', '400,00', '1200,00']);
  });

  it('reads the answer of the different model formats', () => {
    expect(answerText({ choices: [{ message: { content: [{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }] } }] })).toBe('{"a":1}');
    expect(answerText({ choices: [{ message: { content: null, reasoning_content: 'r' } }] })).toBe('r');
    expect(answerText({ result: { response: 'c' } })).toBe('c');
    expect(answerText({ output: [{ content: [{ text: 'd' }] }] })).toBe('d');
    expect(answerText({ response: 'a' })).toBe('a');
    expect(answerText({ response: { x: 1 } })).toBe('{"x":1}');
    expect(answerText({ choices: [{ message: { content: 'b' } }] })).toBe('b');
    expect(answerText(null)).toBe('');
  });
});
