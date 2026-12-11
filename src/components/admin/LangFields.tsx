/**
 * Language tabs for content written in French, Arabic and English.
 * French is required; Arabic and English are optional (the site shows the
 * French text until they are filled). Arabic fields are right-to-left.
 */
import { useId, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { AiImprove, AiTranslate } from './AiTools';

export type Lang = 'fr' | 'ar' | 'en';
export type Tri = Record<Lang, string>;
export const LANG_LABEL: Record<Lang, string> = { fr: 'Français', ar: 'العربية (arabe)', en: 'English (anglais)' };
const LANGS: Lang[] = ['fr', 'ar', 'en'];

export const inputCls =
  'mt-1.5 block w-full rounded-xl border-0 px-3.5 py-2.5 ring-1 ring-mist-300 placeholder:text-mist-400 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-600';

export function LangTabs(props: {
  lang: Lang;
  onChange: (l: Lang) => void;
  /** Languages with an error (red dot). */
  errors: Lang[];
  /** Languages not translated yet ("à traduire"). */
  missing: Lang[];
  /** AI translation of the empty Arabic / English fields from French. */
  translate?: { fr: Record<string, string>; current: (l: 'ar' | 'en') => Record<string, string>; apply: (l: 'ar' | 'en', fields: Record<string, string>) => void };
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <div role="tablist" aria-label="Langue du texte" className="flex flex-wrap gap-1 border-b border-mist-200">
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            role="tab"
            id={`${id}-${l}`}
            aria-selected={props.lang === l}
            aria-controls={`${id}-panel`}
            onClick={() => props.onChange(l)}
            className={`-mb-px inline-flex items-center gap-2 rounded-t-xl border-b-2 px-4 py-2.5 text-sm font-semibold ${
              props.lang === l ? 'border-brand-600 text-brand-700' : 'border-transparent text-mist-600 hover:text-navy-900'
            }`}
          >
            {LANG_LABEL[l]}
            {l === 'fr' && <span className="text-xs font-normal text-mist-500">obligatoire</span>}
            {props.errors.includes(l) ? (
              <span className="size-2 rounded-full bg-red-600" aria-label="(à corriger)" />
            ) : (
              props.missing.includes(l) && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200">à traduire</span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${props.lang}`} className="pt-5">
        {props.translate && props.lang !== 'fr' && (
          <AiTranslate
            key={props.lang}
            lang={props.lang}
            fr={props.translate.fr}
            current={props.translate.current(props.lang)}
            apply={(f) => props.translate?.apply(props.lang as 'ar' | 'en', f)}
          />
        )}
        {props.children}
      </div>
    </div>
  );
}

/** One field of the current language, with counter, hint and error. */
export function TriField(props: {
  lang: Lang;
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  error?: string | undefined;
  hint?: string;
  rows?: number;
  required?: boolean;
  /** French text shown as a placeholder in AR/EN, to help translate. */
  frValue?: string;
}) {
  const id = useId();
  const { lang } = props;
  const common = {
    id,
    value: props.value,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    lang,
    maxLength: props.max,
    'aria-invalid': props.error ? true : undefined,
    'aria-describedby': `${id}-hint ${id}-err`,
    placeholder: lang !== 'fr' && props.frValue ? props.frValue.slice(0, 140) : undefined,
    className: inputCls,
  } as const;
  return (
    <div className="mt-5 first:mt-0">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold">
          {props.label}
          {props.required && lang === 'fr' ? '' : lang !== 'fr' ? <span className="font-normal text-mist-500"> (facultatif)</span> : null}
        </label>
        <span className={`text-xs tabular-nums ${props.value.length > props.max * 0.95 ? 'text-amber-700' : 'text-mist-500'}`} aria-hidden="true">
          {props.value.length} / {props.max}
        </span>
      </div>
      {props.rows ? (
        <textarea {...common} rows={props.rows} onChange={(e) => props.onChange(e.target.value)} className={`${inputCls} resize-y`} />
      ) : (
        <input {...common} onChange={(e) => props.onChange(e.target.value)} />
      )}
      {/* Long French texts: the AI can rewrite them cleanly (with an undo). */}
      {lang === 'fr' && props.rows ? <AiImprove value={props.value} onChange={props.onChange} /> : null}
      <p id={`${id}-hint`} className="mt-1 text-xs text-mist-500">
        {props.hint}
        {lang !== 'fr' && !props.value && ' Vide : le texte français est affiché.'}
      </p>
      {props.error && (
        <p id={`${id}-err`} className="mt-1 text-sm font-medium text-red-700">
          {props.error}
        </p>
      )}
    </div>
  );
}

/** Languages that have at least one error among the given fields ("title.fr"…). */
export function errorLangs(errors: Record<string, string>, fields: string[]): Lang[] {
  return LANGS.filter((l) => fields.some((f) => errors[`${f}.${l}`]));
}

export const emptyTri = (): Tri => ({ fr: '', ar: '', en: '' });

/** `translate` prop of LangTabs for a form made of Tri fields. */
export function triTranslate<K extends string, T extends Record<K, Tri>>(v: T, fields: readonly K[], setV: Dispatch<SetStateAction<T>>) {
  return {
    fr: Object.fromEntries(fields.map((f) => [f, v[f].fr])),
    current: (l: 'ar' | 'en') => Object.fromEntries(fields.map((f) => [f, v[f][l]])),
    apply: (l: 'ar' | 'en', out: Record<string, string>) =>
      setV((x) => {
        const next = { ...x };
        for (const f of fields) if (out[f] && !x[f][l].trim()) next[f] = { ...x[f], [l]: out[f] } as T[K];
        return next;
      }),
  };
}
