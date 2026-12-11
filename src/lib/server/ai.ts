/**
 * Workers AI call for the admin assistant (server-side only).
 *
 * Cost: Workers AI gives 10,000 "Neurons" per day for free (reset 00:00 UTC);
 * beyond that, requests FAIL on the Workers Free plan (nothing is billed
 * without the paid plan). To stay well inside the free allocation the app
 * also counts its own requests: AI_DAILY_LIMIT per UTC day (at most about 65
 * neurons per request with the default model, i.e. under ~8,000 of the 10,000).
 *
 * Tests: with the variable AI_FAKE = "1" (set only by scripts/e2e.mjs, refused
 * by scripts/check-production.mjs) answers come from a local fake, so the
 * forms can be tested without a Cloudflare account.
 */
import type { ChatMessage } from '@/lib/ai/assistant';
import { answerShape, answerText } from '@/lib/ai/assistant';
import { AdminError } from '@/lib/server/admin-projects';
import { getDb, getEnv } from '@/lib/server/env';
import { consume } from '@/lib/server/rate-limit';

export const AI_DAILY_LIMIT = 120;
export const AI_DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';

export interface RunOptions {
  maxTokens: number;
  /** Lets the fake know which answer to give. */
  task: 'invoice' | 'translate' | 'improve';
}

export async function runAi(messages: ChatMessage[], opts: RunOptions): Promise<string> {
  const env = getEnv() as Cloudflare.Env & { AI_FAKE?: string };
  const allowed = await consume(getDb(), 'admin', [{ action: 'ai-day', max: AI_DAILY_LIMIT, windowSeconds: 86_400 }]);
  if (!allowed) {
    throw new AdminError(429, `L’assistant IA a atteint sa limite gratuite du jour (${AI_DAILY_LIMIT} demandes). Il sera de nouveau disponible demain (après 1 h du matin, heure du Maroc).`);
  }
  if (env.AI_FAKE === '1') return fakeAnswer(messages, opts.task);
  if (!env.AI) throw new AdminError(503, 'L’assistant IA n’est pas activé sur ce site (voir docs/ADMIN_AI.md).');
  try {
    const out = await env.AI.run((env.AI_MODEL || AI_DEFAULT_MODEL) as Parameters<Ai['run']>[0], {
      messages,
      max_tokens: opts.maxTokens,
      temperature: 0.1,
    } as never);
    const text = answerText(out);
    // Visible in Cloudflare › Workers › ohproclim › Logs (shape only, no text).
    if (!text.trim()) console.error('[ai] empty answer', answerShape(out));
    return text;
  } catch (err) {
    const msg = String((err as Error)?.message ?? err);
    console.error('[ai] Workers AI failed', msg);
    if (/neuron|quota|limit|429|4006/i.test(msg)) {
      throw new AdminError(429, 'La limite gratuite de Cloudflare pour l’IA est atteinte pour aujourd’hui. Réessayez demain.');
    }
    throw new AdminError(502, 'L’assistant IA ne répond pas pour le moment. Réessayez dans un instant ou remplissez les champs vous-même.');
  }
}

/** Test answers: shaped like a real model's, including one invented price that must be dropped. */
function fakeAnswer(messages: ChatMessage[], task: RunOptions['task']): string {
  const input = messages[messages.length - 1]?.content ?? '';
  if (task === 'invoice') {
    const nums = [...input.matchAll(/\d+/g)].map((m) => Number(m[0]));
    return (
      'Voici le JSON :\n```json\n' +
      JSON.stringify({
        clientName: /karim/i.test(input) ? 'Karim Alaoui' : '',
        clientPhone: '0612345678',
        clientAddress: /tanger/i.test(input) ? 'Tanger' : '',
        subject: 'Installation climatisation',
        lines: [
          { part: 'fournitures', description: 'Climatiseur split 12000 BTU', quantity: nums[0] ?? 1, unit: 'u', unitPrice: nums[1] ?? 0 },
          { part: 'fournitures', description: 'Support mural', quantity: 1, unit: 'u', unitPrice: 777 },
          { part: 'main_oeuvre', description: 'Pose et mise en service', quantity: 3, unit: 'forfait', unitPrice: nums[2] ?? 0 },
        ],
      }) +
      '\n```'
    );
  }
  if (task === 'translate') {
    const fields = JSON.parse(input) as Record<string, string>;
    const ar = /arabe/.test(messages[0]?.content ?? '');
    return JSON.stringify(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, ar ? `ترجمة: ${v}` : `EN: ${v}`])));
  }
  return `Texte amélioré : ${input}`;
}
