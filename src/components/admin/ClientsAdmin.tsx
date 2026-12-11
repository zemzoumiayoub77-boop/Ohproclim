/**
 * Admin › Clients: the people and companies invoiced. A client is added
 * automatically with each new invoice; the director can also add, edit and
 * delete cards here. Deleting a card never touches the invoices.
 */
import { useMemo, useState } from 'react';
import { ClipboardList, Pencil, Phone, Plus, Receipt, Save, Trash2, Users } from 'lucide-react';
import { CLIENT_NOTES_MAX, type ClientInput } from '@/lib/invoices/client';
import { formatMad, INVOICE_LIMITS as L } from '@/lib/invoices/invoice';
import type { Client } from '@/lib/server/clients';
import { api, ApiError } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

const input =
  'mt-1.5 block w-full rounded-xl border-0 bg-white px-3 py-2.5 text-[0.9375rem] ring-1 ring-mist-300 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-600';
const empty = (): ClientInput => ({ name: '', phone: '', address: '', email: '', ice: '', notes: '' });

function ClientForm(props: { client: Client | null; onSaved: (c: Client) => void; onCancel: () => void }) {
  const c = props.client;
  const [v, setV] = useState<ClientInput>(c ? { name: c.name, phone: c.phone, address: c.address, email: c.email, ice: c.ice, notes: c.notes } : empty());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ClientInput, value: string) => {
    setV((x) => ({ ...x, [k]: value }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: '' }));
  };
  async function save() {
    setBusy(true);
    setError('');
    try {
      const out = c ? await api<{ client: Client }>('PUT', `/api/admin/clients/${c.id}`, v) : await api<{ client: Client }>('POST', '/api/admin/clients', v);
      props.onSaved(out.client);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const field = (k: keyof ClientInput, label: string, max: number, extra: Record<string, string> = {}) => (
    <div>
      <label htmlFor={`cl-${k}`} className="text-sm font-semibold">
        {label}
      </label>
      <input id={`cl-${k}`} className={input} value={v[k]} maxLength={max} aria-invalid={Boolean(errors[k])} onChange={(e) => set(k, e.target.value)} dir="auto" autoComplete="off" {...extra} />
      {errors[k] && <p className="mt-1 text-sm font-medium text-red-700">{errors[k]}</p>}
    </div>
  );
  return (
    <form
      className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-brand-200 sm:p-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2 className="text-lg font-bold">{c ? `Modifier « ${c.name} »` : 'Nouveau client'}</h2>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-900 ring-1 ring-red-200">
          {error}
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {field('name', 'Nom du client *', L.clientName)}
        {field('phone', 'Téléphone', L.clientPhone, { inputMode: 'tel', dir: 'ltr' })}
        {field('address', 'Adresse / ville', L.clientAddress)}
        {field('email', 'E-mail', L.clientEmail, { inputMode: 'email', dir: 'ltr' })}
        {field('ice', 'ICE (entreprise)', L.clientIce + 5, { inputMode: 'numeric', dir: 'ltr' })}
        <div className="sm:col-span-2">
          <label htmlFor="cl-notes" className="text-sm font-semibold">
            Note interne
          </label>
          <textarea id="cl-notes" rows={2} className={`${input} resize-y`} value={v.notes} maxLength={CLIENT_NOTES_MAX} onChange={(e) => set('notes', e.target.value)} dir="auto" />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={busy}>
          <Save className="size-4" aria-hidden="true" />
          {busy ? 'Enregistrement…' : c ? 'Enregistrer' : 'Ajouter le client'}
        </button>
        <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={props.onCancel} disabled={busy}>
          Annuler
        </button>
      </div>
    </form>
  );
}

export default function ClientsAdmin({ clients: initial }: { clients: Client[] }) {
  const [clients, setClients] = useState(initial);
  const [editing, setEditing] = useState<Client | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<Client | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? clients.filter((c) => `${c.name} ${c.phone} ${c.address} ${c.email}`.toLowerCase().includes(s)) : clients;
  }, [q, clients]);

  function saved(c: Client) {
    const isNew = editing === 'new';
    setClients((cs) => (isNew ? [...cs, c] : cs.map((x) => (x.id === c.id ? c : x))).sort((a, b) => a.name.localeCompare(b.name, 'fr')));
    setEditing(null);
    setNotice({ kind: 'success', text: isNew ? `Client « ${c.name} » ajouté.` : `Client « ${c.name} » enregistré.` });
  }

  async function remove() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api('DELETE', `/api/admin/clients/${toDelete.id}`);
      setClients((cs) => cs.filter((c) => c.id !== toDelete.id));
      setNotice({ kind: 'success', text: `Client « ${toDelete.name} » supprimé.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as ApiError).message });
    } finally {
      setBusy(false);
      setToDelete(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Clients</h1>
          <p className="mt-1 text-mist-600">{clients.length === 0 ? 'Aucun client pour le moment.' : `${clients.length} client${clients.length > 1 ? 's' : ''}. Chaque nouvelle facture ajoute son client ici.`}</p>
        </div>
        {editing === null && (
          <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden="true" />
            Ajouter un client
          </button>
        )}
      </div>
      <div className="mt-5">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>
      {editing === 'new' && (
        <div className="mt-5">
          <ClientForm client={null} onSaved={saved} onCancel={() => setEditing(null)} />
        </div>
      )}

      {clients.length > 0 ? (
        <>
          <div className="mt-6 max-w-sm">
            <label htmlFor="cl-search" className="sr-only">
              Rechercher un client
            </label>
            <input id="cl-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (nom, téléphone, ville)…" className={input} />
          </div>
          <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3">
            {list.map((c) =>
              editing !== null && editing !== 'new' && editing.id === c.id ? (
                <li key={c.id}>
                  <ClientForm client={c} onSaved={saved} onCancel={() => setEditing(null)} />
                </li>
              ) : (
                <li key={c.id} className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:p-5" data-client={c.id}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                    <p dir="auto" className="min-w-0 text-start text-[1.0625rem] font-bold break-words">
                      {c.name}
                    </p>
                    <p className="text-sm text-mist-600">
                      {c.invoiceCount === 0 ? 'Aucune facture' : `${c.invoiceCount} facture${c.invoiceCount > 1 ? 's' : ''} · ${formatMad(c.invoicedTtc)}`}
                    </p>
                  </div>
                  <div className="mt-1 grid gap-0.5 text-sm text-mist-700">
                    {c.phone && (
                      <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`} dir="ltr" className="inline-flex w-fit items-center gap-1.5 font-medium text-brand-700 hover:underline">
                        <Phone className="size-3.5" aria-hidden="true" />
                        {c.phone}
                      </a>
                    )}
                    {c.address && <p dir="auto" className="text-start break-words">{c.address}</p>}
                    {c.email && <p className="[overflow-wrap:anywhere]">{c.email}</p>}
                    {c.ice && <p>ICE {c.ice}</p>}
                    {c.notes && <p dir="auto" className="text-start whitespace-pre-line text-mist-500">{c.notes}</p>}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a href={`/admin/estimates/new?client=${c.id}`} className={`${btn.base} ${btn.secondary}`}>
                      <ClipboardList className="size-4" aria-hidden="true" />
                      Nouveau devis
                    </a>
                    <a href={`/admin/invoices/new?client=${c.id}`} className={`${btn.base} ${btn.secondary}`}>
                      <Receipt className="size-4" aria-hidden="true" />
                      Nouvelle facture
                    </a>
                    {c.invoiceCount > 0 && (
                      <a href={`/admin/invoices?client=${c.id}`} className={`${btn.base} ${btn.secondary}`}>
                        Voir ses factures
                      </a>
                    )}
                    <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setEditing(c)} aria-label={`Modifier ${c.name}`}>
                      <Pencil className="size-4" aria-hidden="true" />
                      Modifier
                    </button>
                    <button type="button" className={`${btn.base} ${btn.dangerGhost}`} onClick={() => setToDelete(c)} aria-label={`Supprimer ${c.name}`}>
                      <Trash2 className="size-4" aria-hidden="true" />
                      Supprimer
                    </button>
                  </div>
                </li>
              ),
            )}
            {list.length === 0 && <li className="text-mist-600">Aucun client ne correspond.</li>}
          </ul>
        </>
      ) : (
        editing === null && (
          <div className="mt-6 flex flex-col items-center rounded-3xl border border-dashed border-mist-300 px-6 py-14 text-center text-mist-600">
            <Users className="size-10 text-mist-400" aria-hidden="true" />
            <p className="mt-3">Les clients s’ajoutent ici à chaque nouvelle facture. Vous pouvez aussi en ajouter un vous-même.</p>
          </div>
        )
      )}

      <ConfirmDialog open={toDelete !== null} title={`Supprimer le client « ${toDelete?.name ?? ''} » ?`} confirmLabel="Supprimer le client" busy={busy} onConfirm={() => void remove()} onCancel={() => setToDelete(null)}>
        La fiche du client est supprimée. {toDelete && toDelete.invoiceCount > 0 ? `Ses ${toDelete.invoiceCount} facture(s) restent inchangées dans Factures.` : ''}
      </ConfirmDialog>
    </div>
  );
}
