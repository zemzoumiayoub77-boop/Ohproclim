/**
 * Dashboard card: photo storage on Cloudflare R2. Shows the space used
 * against the free allowance and checks that every photo is where it should
 * be (drafts private, published photos public). Offers a one-click repair.
 */
import { useEffect, useState } from 'react';
import { CircleCheck, HardDrive, TriangleAlert, Wrench } from 'lucide-react';
import type { StorageReport } from '@/lib/server/media-store';
import { api } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

/** R2 free allowance (Standard storage), see docs/audit/CLOUDFLARE_FREE_PLAN_VERIFICATION.md. */
const FREE_BYTES = 10 * 1000 ** 3;

function size(bytes: number): string {
  if (bytes < 1000 ** 2) return `${Math.max(1, Math.round(bytes / 1000))} Ko`;
  if (bytes < 1000 ** 3) return `${(bytes / 1000 ** 2).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
  return `${(bytes / 1000 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} Go`;
}
const n = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

function issues(r: StorageReport): string[] {
  const out: string[] = [];
  if (r.extraPublic.length) out.push(`${n(r.extraPublic.length, 'fichier public', 'fichiers publics')} qui ne devrai${r.extraPublic.length > 1 ? 'ent' : 't'} pas l’être (projet en brouillon ou supprimé) : ${r.extraPublic.length > 1 ? 'ils seront retirés' : 'il sera retiré'} du site.`);
  if (r.missingPublic.length) out.push(`${n(r.missingPublic.length, 'photo publiée absente', 'photos publiées absentes')} du site : ${r.missingPublic.length > 1 ? 'elles seront remises' : 'elle sera remise'} en ligne.`);
  if (r.missingPrivate.length) out.push(`${n(r.missingPrivate.length, 'photo sans copie de sécurité privée', 'photos sans copie de sécurité privée')} : la copie sera créée.`);
  if (r.orphans.length) out.push(`${n(r.orphans.length, 'fichier inutilisé', 'fichiers inutilisés')} (photo ou demande supprimée) : ${r.orphans.length > 1 ? 'ils seront supprimés' : 'il sera supprimé'}.`);
  return out;
}

export default function StorageCard() {
  const [report, setReport] = useState<StorageReport | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  useEffect(() => {
    api<{ report: StorageReport }>('GET', '/api/admin/storage')
      .then((r) => setReport(r.report))
      .catch((e: Error) => setError(e.message));
  }, []);

  async function repair() {
    setBusy(true);
    try {
      const out = await api<{ before: StorageReport; after: StorageReport }>('POST', '/api/admin/storage/repair');
      setReport(out.after);
      setNotice(
        out.after.ok
          ? { kind: 'success', text: 'Stockage réparé : tout est en ordre.' }
          : { kind: 'error', text: 'Réparation faite en partie. Voir ci-dessous ce qui reste à faire.' },
      );
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  const used = report ? report.private.bytes + report.public.bytes : 0;
  const todo = report ? issues(report) : [];

  return (
    <section className="mt-6 rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="storage-title">
      <div className="flex items-center gap-2">
        <HardDrive className="size-5 text-brand-600" aria-hidden="true" />
        <h2 id="storage-title" className="text-lg font-bold">
          Photos et stockage
        </h2>
      </div>
      {notice && (
        <div className="mt-4">
          <Notice notice={notice} onClose={() => setNotice(null)} />
        </div>
      )}
      {!report && !error && <p className="mt-3 text-sm text-mist-600" aria-live="polite">Vérification du stockage…</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-800">
          Le stockage n’a pas pu être vérifié : {error}
        </p>
      )}
      {report && (
        <>
          <p className="mt-2 text-sm text-mist-600">
            {n(report.photos, 'photo de réalisation', 'photos de réalisations')} · <strong className="text-navy-900">{size(used)}</strong> utilisés sur les 10 Go gratuits
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-mist-100" role="presentation">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, Math.max(1, (used / FREE_BYTES) * 100))}%` }} />
          </div>
          {used > FREE_BYTES * 0.8 && (
            <p className="mt-3 text-sm font-medium text-amber-900">
              Attention : plus de 80 % de l’espace gratuit est utilisé. Au-delà de 10 Go, Cloudflare facture le stockage. Supprimez d’anciennes réalisations ou contactez la personne qui gère le site.
            </p>
          )}
          {report.ok ? (
            <p className="mt-4 flex items-center gap-2 text-sm font-medium text-emerald-800">
              <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
              Tout est en ordre : seules les photos des réalisations publiées sont visibles sur Internet.
            </p>
          ) : (
            <div className="mt-4 rounded-2xl bg-amber-50/70 p-4 text-sm text-amber-950 ring-1 ring-amber-200">
              <p className="flex items-center gap-2 font-semibold">
                <TriangleAlert className="size-4 shrink-0 text-amber-700" aria-hidden="true" />À corriger
              </p>
              <ul className="mt-2 list-disc space-y-1 ps-5">
                {todo.map((t) => (
                  <li key={t}>{t}</li>
                ))}
                {report.lost.map((l) => (
                  <li key={l.key}>
                    Une photo de « <a className="font-semibold underline" href={`/admin/projects/${l.projectId}`}>{l.title}</a> » est introuvable : supprimez-la puis ajoutez-la de nouveau.
                  </li>
                ))}
              </ul>
              {todo.length > 0 && (
                <button type="button" className={`${btn.base} ${btn.primary} mt-4`} onClick={() => setConfirm(true)} disabled={busy}>
                  <Wrench className="size-4" aria-hidden="true" />
                  Réparer
                </button>
              )}
            </div>
          )}
        </>
      )}
      <ConfirmDialog open={confirm} title="Réparer le stockage des photos ?" confirmLabel="Réparer" busy={busy} onConfirm={repair} onCancel={() => setConfirm(false)}>
        <ul className="list-disc space-y-1 ps-5">
          {todo.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="mt-3">Les fichiers supprimés ne sont utilisés par aucune réalisation ni aucune demande de devis.</p>
      </ConfirmDialog>
    </section>
  );
}
