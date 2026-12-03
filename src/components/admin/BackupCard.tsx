/**
 * Dashboard card: database backups. Shows the automatic weekly backups kept
 * by Cloudflare and lets the director download a copy to keep on a computer
 * (recommended every month). Photos are kept separately (private bucket).
 */
import { useEffect, useState } from 'react';
import { CircleCheck, DatabaseBackup, Download, TriangleAlert } from 'lucide-react';
import type { StoredSnapshot } from '@/lib/server/backup';
import { api, downloadFile } from './api';
import { btn, formatDate, Notice, type NoticeState } from './ui';

interface Info {
  snapshots: StoredSnapshot[];
  downloadedAt: string | null;
  keep: number;
  staleDays: number;
  reminderDays: number;
}

const DAY = 86_400_000;
const daysSince = (iso: string) => Math.floor((Date.now() - new Date(iso.endsWith('Z') ? iso : `${iso}Z`).getTime()) / DAY);
const size = (bytes: number) => (bytes < 1000 ** 2 ? `${Math.max(1, Math.round(bytes / 1000))} Ko` : `${(bytes / 1000 ** 2).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);

export default function BackupCard() {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<NoticeState | null>(null);

  const load = () =>
    api<Info>('GET', '/api/admin/backups')
      .then(setInfo)
      .catch((e: Error) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  async function download(name?: string) {
    setBusy(name ?? 'now');
    setNotice(null);
    try {
      const file = await downloadFile('/api/admin/backups/download', name ? { name } : {});
      setNotice({ kind: 'success', text: `Sauvegarde téléchargée : ${file}. Rangez-la en lieu sûr (clé USB, Google Drive…) : elle contient les coordonnées de vos clients.` });
      void load();
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy('');
    }
  }

  const latest = info?.snapshots[0];
  const stale = !!latest && daysSince(latest.createdAt) > (info?.staleDays ?? 8);
  const remind = !!info && (!info.downloadedAt || daysSince(info.downloadedAt) > info.reminderDays);

  return (
    <section className="mt-6 rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="backup-title">
      <div className="flex items-center gap-2">
        <DatabaseBackup className="size-5 text-brand-600" aria-hidden="true" />
        <h2 id="backup-title" className="text-lg font-bold">
          Sauvegardes
        </h2>
      </div>
      <p className="mt-2 text-sm text-mist-600">
        Réalisations, services, avis, demandes de devis, questions fréquentes et informations de l’entreprise. Les photos ont leur propre copie de sécurité privée.
      </p>
      {notice && (
        <div className="mt-4">
          <Notice notice={notice} onClose={() => setNotice(null)} />
        </div>
      )}
      {!info && !error && <p className="mt-3 text-sm text-mist-600" aria-live="polite">Chargement…</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-800">
          Les sauvegardes n’ont pas pu être chargées : {error}
        </p>
      )}
      {info && (
        <>
          <ul className="mt-4 space-y-2 text-sm">
            <li className={`flex items-start gap-2 ${stale ? 'text-amber-900' : 'text-emerald-800'}`}>
              {stale ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              <span>
                {latest ? (
                  <>
                    Sauvegarde automatique chaque dimanche. Dernière : <strong>{formatDate(latest.createdAt)}</strong> ({size(latest.size)}).
                    {stale && ' Elle date de plus d’une semaine : contactez la personne qui gère le site.'}
                  </>
                ) : (
                  'Sauvegarde automatique chaque dimanche, dans la nuit. Aucune n’a encore été faite : si rien n’apparaît ici après dimanche, contactez la personne qui gère le site.'
                )}
              </span>
            </li>
            <li className={`flex items-start gap-2 ${remind ? 'text-amber-900' : 'text-emerald-800'}`}>
              {remind ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              <span>
                {info.downloadedAt ? (
                  <>
                    Dernière copie téléchargée sur votre ordinateur : <strong>{formatDate(info.downloadedAt)}</strong>.
                  </>
                ) : (
                  'Aucune copie téléchargée pour l’instant.'
                )}
                {remind && ' Nous conseillons d’en télécharger une chaque mois.'}
              </span>
            </li>
          </ul>
          <button type="button" className={`${btn.base} ${btn.primary} mt-4`} onClick={() => download()} disabled={!!busy}>
            <Download className="size-4" aria-hidden="true" />
            {busy === 'now' ? 'Préparation…' : 'Télécharger une sauvegarde'}
          </button>
          {info.snapshots.length > 0 && (
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold text-brand-700">Sauvegardes automatiques conservées ({info.snapshots.length})</summary>
              <p className="mt-2 text-mist-600">Les {info.keep} plus récentes sont gardées, soit environ 3 mois.</p>
              <ul className="mt-2 divide-y divide-mist-100">
                {info.snapshots.map((s) => (
                  <li key={s.key} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      {formatDate(s.createdAt)} <span className="text-mist-500">· {size(s.size)}</span>
                    </span>
                    <button type="button" className={`${btn.base} ${btn.secondary} py-1.5`} onClick={() => download(s.name)} disabled={!!busy} aria-label={`Télécharger la sauvegarde du ${formatDate(s.createdAt)}`}>
                      <Download className="size-4" aria-hidden="true" />
                      {busy === s.name ? '…' : 'Télécharger'}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
