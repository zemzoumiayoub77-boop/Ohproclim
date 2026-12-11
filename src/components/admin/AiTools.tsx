/**
 * Admin AI assistant buttons (Workers AI, free daily allocation).
 * They only fill the form with a DRAFT: nothing is saved until the director
 * reads it and clicks "Enregistrer". See docs/ADMIN_AI.md.
 */
import { Sparkles, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError } from './api';

export const AI_DRAFT_NOTE = 'Brouillon de l’IA : relisez et corrigez avant d’enregistrer.';

export async function askAi<T>(body: Record<string, unknown>): Promise<T> {
  return api<T>('POST', '/api/admin/ai', body);
}
export const aiError = (e: unknown) => (e instanceof ApiError ? e.message : 'L’assistant IA ne répond pas pour le moment.');

const btn =
  'inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-50 px-3.5 py-2 text-sm font-semibold text-violet-900 ring-1 ring-violet-200 hover:bg-violet-100 disabled:cursor-wait disabled:opacity-60';

/**
 * "Traduire depuis le français" for one language: sends the French texts
 * whose translation is still empty, and fills only those fields.
 */
export function AiTranslate(props: {
  lang: 'ar' | 'en';
  /** French text of each field (key → text). */
  fr: Record<string, string>;
  /** Current text of each field in `lang`. */
  current: Record<string, string>;
  apply: (fields: Record<string, string>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const todo = Object.fromEntries(Object.entries(props.fr).filter(([k, v]) => v.trim() && !props.current[k]?.trim()));
  const count = Object.keys(todo).length;
  const name = props.lang === 'ar' ? 'arabe' : 'anglais';

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const out = await askAi<{ fields: Record<string, string> }>({ task: 'translate', lang: props.lang, fields: todo });
      props.apply(out.fields);
      setMsg({ ok: true, text: AI_DRAFT_NOTE });
    } catch (e) {
      setMsg({ ok: false, text: aiError(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-5 rounded-xl bg-violet-50/50 p-3 ring-1 ring-violet-100" data-ai-translate={props.lang}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btn} onClick={run} disabled={busy || count === 0}>
          <Sparkles className="size-4" aria-hidden="true" />
          {busy ? 'Traduction…' : `Traduire en ${name} (IA)`}
        </button>
        <span className="text-xs text-mist-600">
          {count === 0 ? 'Rien à traduire : les champs sont déjà remplis (videz un champ pour le retraduire).' : 'Remplit seulement les champs vides, à partir du français.'}
        </span>
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-sm font-medium ${msg.ok ? 'text-violet-900' : 'text-red-700'}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}

/** "Améliorer le texte" for a French field, with an undo. */
export function AiImprove(props: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [before, setBefore] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const out = await askAi<{ text: string }>({ task: 'improve', text: props.value });
      setBefore(props.value);
      props.onChange(out.text);
      setMsg({ ok: true, text: AI_DRAFT_NOTE });
    } catch (e) {
      setMsg({ ok: false, text: aiError(e) });
    } finally {
      setBusy(false);
    }
  }

  if (!props.value.trim() && before === null) return null;
  return (
    <div className="mt-2" data-ai-improve>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={run} disabled={busy || !props.value.trim()}>
          <Sparkles className="size-4" aria-hidden="true" />
          {busy ? 'Amélioration…' : 'Améliorer le texte (IA)'}
        </button>
        {before !== null && (
          <button
            type="button"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-mist-700 ring-1 ring-mist-300 hover:bg-mist-50"
            onClick={() => {
              props.onChange(before);
              setBefore(null);
              setMsg(null);
            }}
          >
            <Undo2 className="size-4" aria-hidden="true" />
            Revenir à mon texte
          </button>
        )}
      </div>
      {msg && (
        <p role={msg.ok ? 'status' : 'alert'} className={`mt-1.5 text-sm font-medium ${msg.ok ? 'text-violet-900' : 'text-red-700'}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
