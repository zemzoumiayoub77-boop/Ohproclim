/**
 * Admin: list of all projects with quick actions (publish/unpublish, edit, delete).
 */
import { useState } from 'react';
import { Camera, Eye, EyeOff, ExternalLink, ImageOff, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AdminProjectListItem } from '@/lib/server/admin-projects';
import { cardKey, mediaUrl } from '@/lib/media';
import { api } from './api';
import { btn, ConfirmDialog, formatProjectDate, Notice, StatusBadge, type NoticeState } from './ui';

interface Props {
  initial: AdminProjectListItem[];
  mediaBase: string;
  initialNotice?: NoticeState | null;
}

export default function ProjectList({ initial, mediaBase, initialNotice = null }: Props) {
  const [projects, setProjects] = useState(initial);
  const [notice, setNotice] = useState<NoticeState | null>(initialNotice);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<AdminProjectListItem | null>(null);

  async function toggle(p: AdminProjectListItem) {
    const status = p.status === 'published' ? 'draft' : 'published';
    setBusyId(p.id);
    setNotice(null);
    try {
      await api('POST', `/api/admin/projects/${p.id}/status`, { status });
      setProjects((list) => list.map((x) => (x.id === p.id ? { ...x, status } : x)));
      setNotice({
        kind: 'success',
        text: status === 'published' ? `« ${p.titleFr} » est maintenant visible sur le site.` : `« ${p.titleFr} » n’est plus visible sur le site (brouillon).`,
      });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const p = toDelete;
    setBusyId(p.id);
    try {
      await api('DELETE', `/api/admin/projects/${p.id}`);
      setProjects((list) => list.filter((x) => x.id !== p.id));
      setNotice({ kind: 'success', text: `« ${p.titleFr} » a été supprimé, avec ses photos.` });
      setToDelete(null);
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
      setToDelete(null);
    } finally {
      setBusyId(null);
    }
  }

  const published = projects.filter((p) => p.status === 'published').length;

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Réalisations</h1>
          <p className="mt-1 text-mist-600">
            {projects.length === 0
              ? 'Aucun projet pour le moment.'
              : `${projects.length} projet${projects.length > 1 ? 's' : ''}, dont ${published} en ligne.`}
          </p>
        </div>
        <a href="/admin/projects/new" className={`${btn.base} ${btn.primary} self-start sm:self-auto`}>
          <Plus className="size-4" aria-hidden="true" />
          Ajouter un projet
        </a>
      </div>

      <div className="mt-6">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      {projects.length === 0 ? (
        <div className="mt-6 rounded-3xl border-2 border-dashed border-mist-300 bg-white px-6 py-14 text-center">
          <Camera className="mx-auto size-10 text-mist-400" aria-hidden="true" />
          <p className="mt-4 font-semibold">Ajoutez votre premier chantier</p>
          <p className="mt-1 text-sm text-mist-600">Un titre, une ville et quelques photos suffisent.</p>
        </div>
      ) : (
        <ul className="mt-6 grid gap-4">
          {projects.map((p) => (
            <li key={p.id} className="flex flex-col gap-4 rounded-3xl bg-white p-4 shadow-card ring-1 ring-mist-200/80 sm:flex-row sm:items-center sm:p-5">
              <a href={`/admin/projects/${p.id}`} className="block shrink-0" tabIndex={-1} aria-hidden="true">
                {p.cover ? (
                  <img
                    src={mediaUrl(mediaBase, cardKey(p.cover.key))}
                    alt=""
                    width={160}
                    height={112}
                    loading="lazy"
                    className="h-40 w-full rounded-2xl bg-mist-100 object-cover sm:h-24 sm:w-36"
                  />
                ) : (
                  <span className="flex h-40 w-full items-center justify-center rounded-2xl bg-mist-100 text-mist-400 sm:h-24 sm:w-36">
                    <ImageOff className="size-7" />
                  </span>
                )}
              </a>
              <div className="min-w-0 grow">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={p.status} />
                  {p.serviceTitle && <span className="text-xs font-medium text-mist-500">{p.serviceTitle}</span>}
                </div>
                <h2 className="mt-2 truncate text-lg font-bold">
                  <a href={`/admin/projects/${p.id}`} className="hover:text-brand-700">
                    {p.titleFr}
                  </a>
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mist-600">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-3.5" aria-hidden="true" />
                    {p.city}
                  </span>
                  {p.projectDate && <span>{formatProjectDate(p.projectDate)}</span>}
                  <span className="inline-flex items-center gap-1.5">
                    <Camera className="size-3.5" aria-hidden="true" />
                    {p.imageCount} photo{p.imageCount > 1 ? 's' : ''}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                <a href={`/admin/projects/${p.id}`} className={`${btn.base} ${btn.secondary}`}>
                  <Pencil className="size-4" aria-hidden="true" />
                  Modifier
                </a>
                <button
                  type="button"
                  className={`${btn.base} ${p.status === 'published' ? btn.secondary : btn.success}`}
                  onClick={() => toggle(p)}
                  disabled={busyId === p.id || (p.status === 'draft' && p.imageCount === 0)}
                  title={p.status === 'draft' && p.imageCount === 0 ? 'Ajoutez une photo avant de publier' : undefined}
                >
                  {p.status === 'published' ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                  {p.status === 'published' ? 'Dépublier' : 'Publier'}
                  <span className="sr-only"> : {p.titleFr}</span>
                </button>
                {p.status === 'published' && (
                  <a href={`/fr/realisations/${p.slug}`} target="_blank" rel="noopener" className={`${btn.base} ${btn.secondary}`} aria-label={`Voir « ${p.titleFr} » sur le site`}>
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                )}
                <button type="button" className={`${btn.base} ${btn.dangerGhost}`} onClick={() => setToDelete(p)} disabled={busyId === p.id} aria-label={`Supprimer « ${p.titleFr} »`}>
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer ce projet ?"
        confirmLabel="Supprimer définitivement"
        busy={busyId !== null && busyId === toDelete?.id}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      >
        <p>
          « <strong className="text-navy-900">{toDelete?.titleFr}</strong> » et ses {toDelete?.imageCount ?? 0} photo(s) seront supprimés du site. Cette action est
          définitive.
        </p>
        {toDelete?.status === 'published' && <p className="mt-2">Pour le retirer temporairement, utilisez plutôt « Dépublier ».</p>}
      </ConfirmDialog>
    </div>
  );
}
