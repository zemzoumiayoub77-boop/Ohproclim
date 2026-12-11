/**
 * POST /api/admin/ai   admin assistant (Workers AI, free daily allocation)
 *
 *   { task: 'invoice', text }                 → { draft }       invoice draft from a description
 *   { task: 'translate', lang, fields }       → { fields }      French → ar / en
 *   { task: 'improve', text }                 → { text }        French clean-up
 *
 * Nothing is saved here: the answers are drafts shown in the admin forms.
 */
import type { APIRoute } from 'astro';
import {
  AI_LIMITS,
  improvePrompt,
  invoicePrompt,
  parseTranslateInput,
  readImproved,
  readInvoiceDraft,
  readTranslation,
  translatePrompt,
} from '@/lib/ai/assistant';
import { cleanText } from '@/lib/admin/project-input';
import { AdminError } from '@/lib/server/admin-projects';
import { runAi } from '@/lib/server/ai';
import { handle, json, readJson } from '@/lib/server/api';

export const prerender = false;

const UNUSABLE = 'L’assistant IA n’a pas donné de réponse utilisable. Reformulez ou remplissez les champs vous-même.';

function inputText(r: Record<string, unknown>): string {
  const text = cleanText(r['text']);
  if (!text) throw new AdminError(400, 'Écrivez d’abord un texte.');
  if (text.length > AI_LIMITS.input) throw new AdminError(400, `Texte trop long (${AI_LIMITS.input} caractères au maximum).`);
  return text;
}

export const POST: APIRoute = ({ request }) =>
  handle('ai assistant', async () => {
    const raw = await readJson(request);
    const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    switch (r['task']) {
      case 'invoice': {
        const text = inputText(r);
        const answer = await runAi(invoicePrompt(text), { task: 'invoice', maxTokens: 2000 });
        const draft = readInvoiceDraft(answer, text);
        if (!draft || (!draft.lines.length && !draft.clientName && !draft.subject)) {
          console.error('[ai] unusable invoice answer', answer.length, JSON.stringify(answer.slice(0, 160)));
          throw new AdminError(422, UNUSABLE);
        }
        return json({ draft });
      }
      case 'translate': {
        const parsed = parseTranslateInput(r);
        if (!parsed.ok) throw new AdminError(400, parsed.error);
        const chars = Object.values(parsed.fields).join('').length;
        const out = readTranslation(
          await runAi(translatePrompt(parsed.fields, parsed.lang), { task: 'translate', maxTokens: Math.min(3000, 200 + chars * 2) }),
          parsed.fields,
          parsed.lang,
        );
        if (!out) throw new AdminError(422, UNUSABLE);
        return json({ fields: out });
      }
      case 'improve': {
        const text = inputText(r);
        const out = readImproved(await runAi(improvePrompt(text), { task: 'improve', maxTokens: Math.min(2000, 200 + text.length) }));
        if (!out) throw new AdminError(422, UNUSABLE);
        return json({ text: out });
      }
      default:
        throw new AdminError(400, 'Demande inconnue.');
    }
  });
