/**
 * Admin: company information shown on every page (phones, WhatsApp, e-mail,
 * social links) and the optional official details (address, opening hours,
 * ICE, RC), which stay hidden on the site while empty.
 */
import { useId, useState, type ReactNode } from 'react';
import { MessageCircle } from 'lucide-react';
import { parseCompanyInput, type CompanyErrors } from '@/lib/admin/company-input';
import { formatPhone, type CompanyInfo } from '@/lib/company';
import { api } from './api';
import { inputCls } from './LangFields';
import { btn, formatDate, Notice, type NoticeState } from './ui';

interface Form {
  phones: [string, string, string];
  whatsapp: string;
  email: string;
  instagram: string;
  facebook: string;
  address: string;
  hours: { fr: string; ar: string; en: string };
  ice: string;
  rc: string;
  taxId: string;
}

const toForm = (c: CompanyInfo): Form => ({
  phones: [0, 1, 2].map((i) => (c.phones[i] ? formatPhone(c.phones[i]!) : '')) as Form['phones'],
  whatsapp: formatPhone(`+${c.whatsapp}`),
  email: c.email,
  instagram: c.social.instagram,
  facebook: c.social.facebook,
  address: c.address,
  hours: { ...c.hours },
  ice: c.ice,
  rc: c.rc,
  taxId: c.taxId,
});

function Field(props: { label: string; hint?: string; error?: string | undefined; children: (id: string, describedBy: string) => ReactNode; optional?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {props.label}
        {props.optional && <span className="font-normal text-mist-500"> (facultatif)</span>}
      </label>
      {props.children(id, `${id}-hint ${id}-err`)}
      {props.hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-mist-500">
          {props.hint}
        </p>
      )}
      {props.error && (
        <p id={`${id}-err`} className="mt-1 text-sm font-medium text-red-700">
          {props.error}
        </p>
      )}
    </div>
  );
}

const section = 'rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-7';

export default function CompanyAdmin({ initial, updatedAt: initialUpdatedAt }: { initial: CompanyInfo; updatedAt: string | null }) {
  const [saved, setSaved] = useState<CompanyInfo>(initial);
  const [f, setF] = useState<Form>(toForm(initial));
  const [errors, setErrors] = useState<CompanyErrors>({});
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    const field = (k === 'phones' ? 'phones' : k) as keyof CompanyErrors;
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const payload = () => ({ ...f, phones: f.phones.filter((p) => p.trim()) });

  async function save() {
    setNotice(null);
    const local = parseCompanyInput(payload());
    if (!local.ok) {
      setErrors(local.errors);
      setNotice({ kind: 'error', text: 'Certains champs sont à corriger.' });
      return;
    }
    setBusy(true);
    try {
      const out = await api<{ company: CompanyInfo; updatedAt: string | null }>('PUT', '/api/admin/company', payload());
      setSaved(out.company);
      setF(toForm(out.company));
      setUpdatedAt(out.updatedAt);
      setErrors({});
      setNotice({ kind: 'success', text: 'Informations enregistrées : toutes les pages du site sont à jour.' });
    } catch (e) {
      const err = e as Error & { fields?: CompanyErrors };
      setErrors(err.fields ?? {});
      setNotice({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const phoneOptions = f.phones.filter((p) => p.trim());

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Informations de l’entreprise</h1>
      <p className="mt-1 max-w-2xl text-mist-600">
        Ces informations apparaissent sur tout le site : en-tête, pied de page, page Contact et bouton WhatsApp.
        {updatedAt ? ` Dernière modification : ${formatDate(updatedAt)}.` : ' Les valeurs vérifiées lors de la mise en place sont affichées ci-dessous.'}
      </p>

      <div className="mt-6">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <form
        noValidate
        className="mt-6 grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className={section} aria-labelledby="contact-title">
          <h2 id="contact-title" className="text-lg font-bold">Contact</h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-semibold">Téléphones</legend>
              <p className="mt-1 text-xs text-mist-500">Le premier numéro est le numéro principal (en-tête du site). Jusqu’à 3 numéros.</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {f.phones.map((p, i) => (
                  <input
                    key={i}
                    type="tel"
                    dir="ltr"
                    inputMode="tel"
                    aria-label={i === 0 ? 'Téléphone principal' : `Téléphone ${i + 1} (facultatif)`}
                    aria-invalid={errors.phones ? true : undefined}
                    placeholder={i === 0 ? '06 12 34 56 78' : 'Facultatif'}
                    value={p}
                    maxLength={30}
                    onChange={(e) => {
                      const next = [...f.phones] as Form['phones'];
                      next[i] = e.target.value;
                      set('phones', next);
                    }}
                    className={inputCls}
                  />
                ))}
              </div>
              {errors.phones && <p className="mt-1 text-sm font-medium text-red-700">{errors.phones}</p>}
            </fieldset>
            <Field label="Numéro WhatsApp" hint="Le numéro qui reçoit les messages du site (bouton vert et formulaire de devis)." error={errors.whatsapp}>
              {(id, d) => (
                <div>
                  <input id={id} type="tel" dir="ltr" inputMode="tel" maxLength={30} aria-describedby={d} aria-invalid={errors.whatsapp ? true : undefined} value={f.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} className={inputCls} />
                  {phoneOptions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {phoneOptions.map((p) => (
                        <button key={p} type="button" className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50" onClick={() => set('whatsapp', p)}>
                          Utiliser {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Field>
            <Field label="E-mail" error={errors.email}>
              {(id, d) => <input id={id} type="email" dir="ltr" maxLength={120} aria-describedby={d} aria-invalid={errors.email ? true : undefined} value={f.email} onChange={(e) => set('email', e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Instagram" optional hint="Adresse complète de la page. Vide : le lien n’est pas affiché." error={errors.instagram}>
              {(id, d) => <input id={id} type="url" dir="ltr" maxLength={300} placeholder="https://www.instagram.com/…" aria-describedby={d} aria-invalid={errors.instagram ? true : undefined} value={f.instagram} onChange={(e) => set('instagram', e.target.value)} className={inputCls} />}
            </Field>
            <Field label="Facebook" optional hint="Adresse complète de la page. Vide : le lien n’est pas affiché." error={errors.facebook}>
              {(id, d) => <input id={id} type="url" dir="ltr" maxLength={300} placeholder="https://www.facebook.com/…" aria-describedby={d} aria-invalid={errors.facebook ? true : undefined} value={f.facebook} onChange={(e) => set('facebook', e.target.value)} className={inputCls} />}
            </Field>
          </div>
          <p className="mt-5 flex items-center gap-2 text-sm text-mist-600">
            <MessageCircle className="size-4 shrink-0 text-whatsapp-600" aria-hidden="true" />
            Après un changement de numéro, testez le bouton WhatsApp du site.
          </p>
        </section>

        <section className={section} aria-labelledby="official-title">
          <h2 id="official-title" className="text-lg font-bold">Informations officielles</h2>
          <p className="mt-1 text-sm text-mist-600">À remplir uniquement avec les informations officielles de l’entreprise. Tant qu’un champ est vide, il n’apparaît pas sur le site.</p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Adresse" optional hint="Affichée sur la page Contact et en bas de chaque page." error={errors.address}>
                {(id, d) => <input id={id} dir="auto" maxLength={200} aria-describedby={d} aria-invalid={errors.address ? true : undefined} value={f.address} onChange={(e) => set('address', e.target.value)} className={inputCls} />}
              </Field>
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-semibold">
                Horaires d’ouverture <span className="font-normal text-mist-500">(facultatif)</span>
              </legend>
              <p className="mt-1 text-xs text-mist-500">Par exemple : « Du lundi au samedi, de 9 h à 18 h ». Si l’arabe ou l’anglais est vide, le texte français est affiché.</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                {(['fr', 'ar', 'en'] as const).map((l) => (
                  <input
                    key={l}
                    dir={l === 'ar' ? 'rtl' : 'ltr'}
                    lang={l}
                    maxLength={200}
                    aria-label={`Horaires en ${l === 'fr' ? 'français' : l === 'ar' ? 'arabe' : 'anglais'}`}
                    placeholder={l === 'fr' ? 'Français' : l === 'ar' ? 'العربية' : 'English'}
                    value={f.hours[l]}
                    onChange={(e) => set('hours', { ...f.hours, [l]: e.target.value })}
                    className={inputCls}
                  />
                ))}
              </div>
              {errors.hours && <p className="mt-1 text-sm font-medium text-red-700">{errors.hours}</p>}
            </fieldset>
            <Field label="ICE" optional hint="Identifiant commun de l’entreprise (15 chiffres)." error={errors.ice}>
              {(id, d) => <input id={id} dir="ltr" inputMode="numeric" maxLength={20} aria-describedby={d} aria-invalid={errors.ice ? true : undefined} value={f.ice} onChange={(e) => set('ice', e.target.value)} className={inputCls} />}
            </Field>
            <Field label="RC" optional hint="Numéro du registre de commerce (et ville)." error={errors.rc}>
              {(id, d) => <input id={id} dir="ltr" maxLength={40} aria-describedby={d} aria-invalid={errors.rc ? true : undefined} value={f.rc} onChange={(e) => set('rc', e.target.value)} className={inputCls} />}
            </Field>
            <Field label="IF" optional hint="Identifiant fiscal (chiffres)." error={errors.taxId}>
              {(id, d) => <input id={id} dir="ltr" inputMode="numeric" maxLength={16} aria-describedby={d} aria-invalid={errors.taxId ? true : undefined} value={f.taxId} onChange={(e) => set('taxId', e.target.value)} className={inputCls} />}
            </Field>
          </div>
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          <button
            type="button"
            className={`${btn.base} ${btn.secondary}`}
            disabled={busy}
            onClick={() => {
              setF(toForm(saved));
              setErrors({});
              setNotice({ kind: 'info', text: 'Modifications annulées.' });
            }}
          >
            Annuler les modifications
          </button>
        </div>
      </form>
    </div>
  );
}
