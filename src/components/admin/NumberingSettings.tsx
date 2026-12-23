/**
 * Factures › Numérotation: the number of the next invoice of this year.
 * E.g. 20 when invoices 1 to 19 were already written by hand: the next invoice
 * is F-<year>-020, then 021… It can only go up (never a number already used).
 */
import { useState } from 'react';
import { Hash, Save } from 'lucide-react';
import { docNumber } from '@/lib/invoices/kinds';
import type { InvoiceNumbering } from '@/lib/server/invoices';
import { api, ApiError } from './api';
import { btn, Notice, type NoticeState } from './ui';

const input =
  'mt-1.5 block w-full max-w-40 rounded-xl border-0 bg-white px-3 py-2.5 text-[0.9375rem] ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-600';

export default function NumberingSettings({ initial }: { initial: InvoiceNumbering }) {
  const [n, setN] = useState(initial);
  const [value, setValue] = useState(String(initial.next));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  async function save() {
    setBusy(true);
    setError('');
    setNotice(null);
    try {
      const out = await api<{ numbering: InvoiceNumbering }>('PUT', '/api/admin/invoices/numbering', { next: value });
      setN(out.numbering);
      setValue(String(out.numbering.next));
      setNotice({ kind: 'success', text: `Enregistré : la prochaine facture sera ${docNumber('invoice', out.numbering.year, out.numbering.next)}.` });
    } catch (e) {
      const err = e as ApiError;
      setError(err.fields['next'] ?? err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="numbering-title" data-numbering>
      <h2 id="numbering-title" className="flex items-center gap-2 text-lg font-bold">
        <Hash className="size-5 text-brand-600" aria-hidden="true" />
        Numérotation des factures {n.year}
      </h2>
      <p className="mt-1 text-[0.9375rem] text-mist-600">
        {n.last === 0 ? `Aucune facture en ${n.year} pour le moment.` : `Dernière facture : ${docNumber('invoice', n.year, n.last)}.`} Prochaine facture :{' '}
        <strong className="text-navy-900" data-next>
          {docNumber('invoice', n.year, n.next)}
        </strong>
        .
      </p>
      <div className="mt-3">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div>
          <label htmlFor="num-next" className="text-sm font-semibold">
            Numéro de la prochaine facture
          </label>
          <input id="num-next" className={input} inputMode="numeric" dir="ltr" value={value} aria-invalid={Boolean(error)} aria-describedby="num-help" onChange={(e) => setValue(e.target.value)} autoComplete="off" />
        </div>
        <button type="submit" className={`${btn.base} ${btn.secondary}`} disabled={busy}>
          <Save className="size-4" aria-hidden="true" />
          {busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>
      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
      <p id="num-help" className="mt-2 text-xs text-mist-500">
        Par exemple 20 si les factures 1 à 19 de {n.year} ont déjà été faites à la main. Le numéro peut seulement augmenter. Chaque nouvelle année recommence à 001, sauf si vous choisissez un autre numéro ici en janvier.
      </p>
    </section>
  );
}
