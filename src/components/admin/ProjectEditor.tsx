/**
 * Admin: create or edit one project. Sections: texts (FR required, AR/EN
 * optional), details, photos (compressed in the browser, upload progress),
 * publication, deletion.
 */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Camera, ExternalLink, Eye, EyeOff, LoaderCircle, Save, Star, Trash2, Upload } from 'lucide-react';
import { LIMITS, MIN_YEAR, parseProjectInput, UPLOAD, type FieldErrors, type ProjectInput } from '@/lib/admin/project-input';
import type { AdminImage, AdminProject, ServiceOption } from '@/lib/server/admin-projects';
import { adminMediaUrl, cardKey } from '@/lib/media';
import { AiImprove, AiTranslate } from './AiTools';
import { api, ApiError, uploadForm } from './api';
import { processImage, checkPickedFile } from '@/lib/client/image-process';
import { btn, ConfirmDialog, monthName, Notice, StatusBadge, type NoticeState } from './ui';

interface Props {
  project: AdminProject | null;
  services: ServiceOption[];
  created?: boolean;
}

type Form = Record<keyof ProjectInput, string>;

const toForm = (p: AdminProject | null): Form => ({
  slug: p?.slug ?? '',
  titleFr: p?.titleFr ?? '',
  titleAr: p?.titleAr ?? '',
  titleEn: p?.titleEn ?? '',
  summaryFr: p?.summaryFr ?? '',
  summaryAr: p?.summaryAr ?? '',
  summaryEn: p?.summaryEn ?? '',
  city: p?.city ?? '',
  cityAr: p?.cityAr ?? '',
  cityEn: p?.cityEn ?? '',
  year: p?.year ? String(p.year) : '',
  month: p?.month ? String(p.month) : '',
  serviceId: p?.serviceId ? String(p.serviceId) : '',
  clientName: p?.clientName ?? '',
});

interface UploadItem {
  id: number;
  name: string;
  preview: string;
  stage: 'waiting' | 'preparing' | 'uploading' | 'error';
  progress: number;
  error?: string;
}

const inputCls =
  'mt-1.5 block w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-[0.9375rem] text-navy-900 ring-1 ring-mist-300 placeholder:text-mist-400 focus:ring-2 focus:ring-brand-600 focus:outline-none aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-red-500';

function Field(props: { id: string; label: string; hint?: string | undefined; error?: string | undefined; count?: [number, number] | undefined; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={props.id} className="text-sm font-semibold text-navy-900">
          {props.label}
        </label>
        {props.count && (
          <span className={`text-xs tabular-nums ${props.count[0] > props.count[1] ? 'font-semibold text-red-700' : 'text-mist-500'}`}>
            {props.count[0]} / {props.count[1]}
          </span>
        )}
      </div>
      {props.children}
      {props.hint && !props.error && (
        <p id={`${props.id}-hint`} className="mt-1.5 text-xs text-mist-500">
          {props.hint}
        </p>
      )}
      {props.error && (
        <p id={`${props.id}-error`} className="mt-1.5 text-sm font-medium text-red-700">
          {props.error}
        </p>
      )}
    </div>
  );
}

function Card(props: { title: string; description?: string | undefined; children: ReactNode; id?: string }) {
  return (
    <section id={props.id} className="rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-7" aria-labelledby={`${props.id ?? props.title}-h`}>
      <h2 id={`${props.id ?? props.title}-h`} className="text-lg font-bold">
        {props.title}
      </h2>
      {props.description && <p className="mt-1 text-sm text-mist-600">{props.description}</p>}
      <div className="mt-5">{props.children}</div>
    </section>
  );
}

const LANGS = [
  { code: 'Fr', label: 'Français', lang: 'fr', dir: 'ltr', required: true },
  { code: 'Ar', label: 'العربية (arabe)', lang: 'ar', dir: 'rtl', required: false },
  { code: 'En', label: 'English (anglais)', lang: 'en', dir: 'ltr', required: false },
] as const;

export default function ProjectEditor({ project: initial, services, created = false }: Props) {
  const [project, setProject] = useState<AdminProject | null>(initial);
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [saved, setSaved] = useState<Form>(() => toForm(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<NoticeState | null>(created ? { kind: 'success', text: 'Projet créé. Ajoutez maintenant des photos, puis publiez-le.' } : null);
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [imageBusy, setImageBusy] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ type: 'project' } | { type: 'image'; image: AdminImage } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadSeq = useRef(0);
  const queueRunning = useRef(false);
  const queue = useRef<{ item: UploadItem; file: File }[]>([]);

  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);
  const uploading = uploads.some((u) => u.stage !== 'error');

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty || uploading) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, uploading]);

  useEffect(() => {
    if (created) window.history.replaceState(null, '', window.location.pathname);
  }, [created]);

  const set = (k: keyof ProjectInput) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const a11y = (k: keyof ProjectInput, hint?: boolean) => ({
    id: k,
    name: k,
    'aria-invalid': errors[k] ? true : undefined,
    'aria-describedby': errors[k] ? `${k}-error` : hint ? `${k}-hint` : undefined,
  });

  async function save(e: { preventDefault: () => void }) {
    e.preventDefault();
    setNotice(null);
    const parsed = parseProjectInput(form);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setNotice({ kind: 'error', text: 'Certains champs sont à corriger (voir en rouge).' });
      const first = Object.keys(parsed.errors)[0];
      if (first) document.getElementById(first)?.focus();
      return;
    }
    setSaving(true);
    try {
      if (!project) {
        const r = await api<{ id: number; slug: string }>('POST', '/api/admin/projects', parsed.value);
        setSaved(form); // avoid the "unsaved changes" warning while leaving
        window.location.assign(`/admin/projects/${r.id}?created=1`);
        return;
      }
      const r = await api<{ slug: string }>('PUT', `/api/admin/projects/${project.id}`, parsed.value);
      const next = { ...form, slug: r.slug };
      setForm(next);
      setSaved(next);
      setErrors({});
      setProject({ ...project, ...parsed.value, slug: r.slug });
      setNotice({
        kind: 'success',
        text: project.status === 'published' ? 'Modifications enregistrées. Elles sont déjà visibles sur le site.' : 'Modifications enregistrées.',
      });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields as FieldErrors);
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(status: 'draft' | 'published') {
    if (!project) return;
    if (dirty) {
      setNotice({ kind: 'info', text: 'Enregistrez d’abord vos modifications.' });
      return;
    }
    setStatusBusy(true);
    setNotice(null);
    try {
      await api('POST', `/api/admin/projects/${project.id}/status`, { status });
      setProject({ ...project, status });
      setNotice({
        kind: 'success',
        text: status === 'published' ? 'Projet publié : il est maintenant visible sur le site.' : 'Projet dépublié : il n’est plus visible sur le site.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setStatusBusy(false);
    }
  }

  // ---------------------------------------------------------------- photos
  function addFiles(files: FileList | File[]) {
    if (!project) return;
    const list = Array.from(files);
    const room = UPLOAD.maxImagesPerProject - project.images.length - queue.current.length;
    if (list.length > room) {
      setNotice({ kind: 'error', text: `Un projet peut avoir ${UPLOAD.maxImagesPerProject} photos au maximum (encore ${Math.max(0, room)} possible(s)).` });
    }
    const items: UploadItem[] = [];
    for (const file of list.slice(0, Math.max(0, room))) {
      const problem = checkPickedFile(file);
      const item: UploadItem = {
        id: ++uploadSeq.current,
        name: file.name,
        preview: problem ? '' : URL.createObjectURL(file),
        stage: problem ? 'error' : 'waiting',
        progress: 0,
        ...(problem ? { error: problem } : {}),
      };
      items.push(item);
      if (!problem) queue.current.push({ item, file });
    }
    setUploads((u) => [...u, ...items]);
    void runQueue();
  }

  const patchUpload = (id: number, patch: Partial<UploadItem>) => setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  const removeUpload = (id: number) =>
    setUploads((list) => {
      const u = list.find((x) => x.id === id);
      if (u?.preview) URL.revokeObjectURL(u.preview);
      return list.filter((x) => x.id !== id);
    });

  async function runQueue() {
    if (queueRunning.current || !project) return;
    queueRunning.current = true;
    let added = 0;
    try {
      for (let next = queue.current.shift(); next; next = queue.current.shift()) {
        const { item, file } = next;
        try {
          patchUpload(item.id, { stage: 'preparing' });
          const img = await processImage(file);
          patchUpload(item.id, { stage: 'uploading', progress: 0 });
          const fd = new FormData();
          fd.append('full', img.full, `photo.${img.ext}`);
          fd.append('card', img.card, `photo-800.${img.ext}`);
          const r = await uploadForm<{ image: AdminImage; coverImageId: number | null }>(`/api/admin/projects/${project.id}/images`, fd, (p) =>
            patchUpload(item.id, { progress: p }),
          );
          setProject((p) => (p ? { ...p, images: [...p.images, r.image], coverImageId: r.coverImageId } : p));
          removeUpload(item.id);
          added++;
        } catch (err) {
          patchUpload(item.id, { stage: 'error', error: (err as Error).message });
        }
      }
    } finally {
      queueRunning.current = false;
    }
    if (added) setNotice({ kind: 'success', text: added > 1 ? `${added} photos ajoutées.` : 'Photo ajoutée.' });
  }

  async function imageAction(image: AdminImage, action: 'cover' | 'up' | 'down') {
    if (!project) return;
    setImageBusy(image.id);
    setNotice(null);
    try {
      await api('PATCH', `/api/admin/projects/${project.id}/images/${image.id}`, { action });
      setProject((p) => {
        if (!p) return p;
        if (action === 'cover') return { ...p, coverImageId: image.id };
        const imgs = [...p.images];
        const i = imgs.findIndex((x) => x.id === image.id);
        const j = action === 'up' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= imgs.length) return p;
        [imgs[i], imgs[j]] = [imgs[j] as AdminImage, imgs[i] as AdminImage];
        return { ...p, images: imgs };
      });
      if (action === 'cover') setNotice({ kind: 'success', text: 'Photo principale modifiée.' });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setImageBusy(null);
    }
  }

  async function runConfirm() {
    if (!project || !confirm) return;
    setConfirmBusy(true);
    try {
      if (confirm.type === 'project') {
        await api('DELETE', `/api/admin/projects/${project.id}`);
        setSaved(form);
        window.location.assign('/admin/projects?deleted=1');
        return;
      }
      const img = confirm.image;
      const r = await api<{ coverImageId: number | null }>('DELETE', `/api/admin/projects/${project.id}/images/${img.id}`);
      setProject((p) => (p ? { ...p, images: p.images.filter((x) => x.id !== img.id), coverImageId: r.coverImageId } : p));
      setNotice({ kind: 'success', text: 'Photo supprimée.' });
      setConfirm(null);
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  };

  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear + 1 - MIN_YEAR + 1 }, (_, i) => thisYear + 1 - i);
  const publicUrl = project ? `/fr/realisations/${project.slug}` : '';
  const hasPhotos = (project?.images.length ?? 0) > 0;

  return (
    <div>
      <a href="/admin/projects" className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 hover:text-brand-800">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Toutes les réalisations
      </a>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{project ? project.titleFr || 'Projet' : 'Nouveau projet'}</h1>
        {project && <StatusBadge status={project.status} />}
      </div>

      <div className="sticky top-[4.25rem] z-20 mt-5">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-6">
        <form onSubmit={save} noValidate className="grid gap-6" aria-label="Informations du projet">
          <Card title="Textes" description="Le français est obligatoire. L’arabe et l’anglais sont facultatifs : s’ils sont vides, le texte français est affiché.">
            <div className="grid gap-6">
              {LANGS.map((l) => {
                const t = `title${l.code}` as const;
                const s = `summary${l.code}` as const;
                return (
                  <fieldset key={l.code} className="grid gap-4 rounded-2xl bg-mist-50 p-4 ring-1 ring-mist-200 sm:p-5">
                    <legend className="sr-only">{l.label}</legend>
                    <p className="text-xs font-bold tracking-wide text-brand-700 uppercase" aria-hidden="true">
                      {l.label}
                      {l.required ? ' · obligatoire' : ''}
                    </p>
                    {l.lang !== 'fr' && (
                      <AiTranslate
                        lang={l.lang}
                        fr={{ title: form.titleFr, summary: form.summaryFr, city: form.city }}
                        current={{ title: form[t], summary: form[s], city: l.lang === 'ar' ? form.cityAr : form.cityEn }}
                        apply={(out) =>
                          setForm((f) => {
                            const c = l.lang === 'ar' ? 'cityAr' : 'cityEn';
                            return {
                              ...f,
                              ...(out['title'] && !f[t].trim() ? { [t]: out['title'] } : {}),
                              ...(out['summary'] && !f[s].trim() ? { [s]: out['summary'] } : {}),
                              ...(out['city'] && !f[c].trim() ? { [c]: out['city'] } : {}),
                            };
                          })
                        }
                      />
                    )}
                    <Field id={t} label={`Titre (${l.label.split(' ')[0]})`} error={errors[t]} count={[form[t].length, LIMITS.title]}>
                      <input {...a11y(t)} className={inputCls} value={form[t]} onChange={set(t)} lang={l.lang} dir={l.dir} maxLength={LIMITS.title + 20} required={l.required} autoComplete="off" />
                    </Field>
                    <Field id={s} label={`Description courte (${l.label.split(' ')[0]})`} error={errors[s]} count={[form[s].length, LIMITS.summary]}>
                      <textarea {...a11y(s)} className={`${inputCls} min-h-28 resize-y`} value={form[s]} onChange={set(s)} lang={l.lang} dir={l.dir} rows={4} />
                      {l.lang === 'fr' && <AiImprove value={form.summaryFr} onChange={(x) => setForm((f) => ({ ...f, summaryFr: x }))} />}
                    </Field>
                  </fieldset>
                );
              })}
            </div>
          </Card>

          <Card title="Détails">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="city" label="Ville (obligatoire)" error={errors.city}>
                <input {...a11y('city')} className={inputCls} value={form.city} onChange={set('city')} maxLength={LIMITS.city + 10} placeholder="ex. Casablanca" autoComplete="off" />
              </Field>
              <Field id="serviceId" label="Service" error={errors.serviceId}>
                <select {...a11y('serviceId')} className={inputCls} value={form.serviceId} onChange={set('serviceId')}>
                  <option value="">Aucun</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                      {s.published ? '' : ' (non affiché sur le site)'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="cityAr" label="Ville en arabe (facultatif)" error={errors.cityAr}>
                <input {...a11y('cityAr')} className={inputCls} value={form.cityAr} onChange={set('cityAr')} lang="ar" dir="rtl" placeholder="الدار البيضاء" autoComplete="off" />
              </Field>
              <Field id="cityEn" label="Ville en anglais (facultatif)" error={errors.cityEn}>
                <input {...a11y('cityEn')} className={inputCls} value={form.cityEn} onChange={set('cityEn')} lang="en" placeholder="Casablanca" autoComplete="off" />
              </Field>
              <Field id="year" label="Année du chantier" error={errors.year}>
                <select {...a11y('year')} className={inputCls} value={form.year} onChange={set('year')}>
                  <option value="">Non précisée</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="month" label="Mois (facultatif)" error={errors.month}>
                <select {...a11y('month')} className={inputCls} value={form.month} onChange={set('month')} disabled={!form.year}>
                  <option value="">Non précisé</option>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {monthName(i + 1)}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field
                  id="clientName"
                  label="Nom du client (facultatif)"
                  hint="Affiché sur le site. Ne l’indiquez qu’avec l’accord écrit du client."
                  error={errors.clientName}
                >
                  <input {...a11y('clientName', true)} className={inputCls} value={form.clientName} onChange={set('clientName')} maxLength={LIMITS.client + 10} autoComplete="off" />
                </Field>
              </div>
              {project && (
                <div className="sm:col-span-2">
                  <Field id="slug" label="Adresse de la page" hint={`Lettres sans accents, chiffres et tirets. Changer l’adresse d’un projet publié casse les liens déjà partagés.`} error={errors.slug}>
                    <div className="mt-1.5 flex items-center rounded-xl bg-mist-50 ring-1 ring-mist-300 focus-within:ring-2 focus-within:ring-brand-600">
                      <span className="shrink-0 ps-3.5 text-sm text-mist-500" dir="ltr">
                        /fr/realisations/
                      </span>
                      <input
                        {...a11y('slug', true)}
                        className="block w-full min-w-0 rounded-e-xl border-0 bg-transparent py-2.5 pe-3.5 ps-0.5 text-[0.9375rem] focus:outline-none"
                        value={form.slug}
                        onChange={set('slug')}
                        dir="ltr"
                        autoCapitalize="off"
                        spellCheck={false}
                      />
                    </div>
                  </Field>
                </div>
              )}
            </div>
          </Card>

          <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-mist-200 bg-mist-50/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
            <button type="submit" className={`${btn.base} ${btn.primary}`} disabled={saving || (!!project && !dirty)}>
              {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
              {saving ? 'Enregistrement…' : project ? 'Enregistrer les modifications' : 'Créer le projet'}
            </button>
            {project && dirty && <span className="text-sm font-medium text-amber-800">Modifications non enregistrées</span>}
          </div>
        </form>
          <div>
          <Card
            id="photos"
            title="Photos"
            description={
              project
                ? `La photo principale (étoile) est affichée en premier et sur la liste des réalisations. JPEG, PNG, WebP ou HEIC, ${Math.round(UPLOAD.maxInputBytes / 1024 / 1024)} Mo maximum : les photos sont réduites et compressées automatiquement avant l’envoi.`
                : undefined
            }
          >
            {!project ? (
              <p className="flex items-center gap-3 rounded-2xl bg-mist-50 p-4 text-sm text-mist-600 ring-1 ring-mist-200">
                <Camera className="size-5 shrink-0 text-mist-400" aria-hidden="true" />
                Enregistrez d’abord le projet pour ajouter des photos.
              </p>
            ) : (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragOver ? 'border-brand-500 bg-brand-50' : 'border-mist-300 bg-mist-50'}`}
                >
                  <Upload className="size-8 text-brand-600" aria-hidden="true" />
                  <button type="button" className={`${btn.base} ${btn.primary}`} onClick={() => fileInput.current?.click()}>
                    Choisir des photos
                  </button>
                  <p className="text-xs text-mist-500">ou glissez-les ici · plusieurs photos possibles</p>
                  <input
                    ref={fileInput}
                    type="file"
                    accept={UPLOAD.acceptedInput.join(',')}
                    multiple
                    className="sr-only"
                    tabIndex={-1}
                    aria-label="Choisir des photos"
                    onChange={(e) => {
                      if (e.target.files) addFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>

                {uploads.length > 0 && (
                  <ul className="mt-4 grid gap-2" aria-label="Photos en cours d’envoi">
                    {uploads.map((u) => (
                      <li key={u.id} className="flex items-center gap-3 rounded-2xl bg-mist-50 p-2.5 ring-1 ring-mist-200">
                        {u.preview ? <img src={u.preview} alt="" className="size-12 shrink-0 rounded-lg object-cover" /> : <span className="size-12 shrink-0 rounded-lg bg-mist-200" />}
                        <div className="min-w-0 grow">
                          <p className="truncate text-sm font-semibold">{u.name}</p>
                          {u.stage === 'error' ? (
                            <p className="text-sm text-red-700">{u.error}</p>
                          ) : (
                            <>
                              <p className="text-xs text-mist-600">
                                {u.stage === 'waiting' ? 'En attente…' : u.stage === 'preparing' ? 'Préparation (redimensionnement et compression)…' : `Envoi… ${Math.round(u.progress * 100)} %`}
                              </p>
                              <div
                                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-mist-200"
                                role="progressbar"
                                aria-label={`Envoi de ${u.name}`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={Math.round(u.progress * 100)}
                              >
                                <div className="h-full rounded-full bg-brand-600 transition-[width] duration-200" style={{ width: `${u.stage === 'uploading' ? Math.max(4, u.progress * 100) : u.stage === 'preparing' ? 4 : 0}%` }} />
                              </div>
                            </>
                          )}
                        </div>
                        {u.stage === 'error' && (
                          <button type="button" className="rounded-lg px-2 py-1 text-sm font-semibold text-mist-600 hover:bg-mist-200" onClick={() => removeUpload(u.id)}>
                            Fermer
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {project.images.length > 0 && (
                  <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {project.images.map((img, i) => {
                      const isCover = img.id === project.coverImageId;
                      const busy = imageBusy === img.id;
                      return (
                        <li key={img.id} className={`overflow-hidden rounded-2xl bg-white ring-1 ${isCover ? 'ring-2 ring-brand-600' : 'ring-mist-200'}`}>
                          <div className="relative">
                            <a href={adminMediaUrl(img.key)} target="_blank" rel="noopener" aria-label={`Agrandir la photo ${i + 1}`}>
                              <img src={adminMediaUrl(cardKey(img.key))} alt="" width={img.width} height={img.height} loading="lazy" className="aspect-[4/3] w-full bg-mist-100 object-cover" />
                            </a>
                            {isCover && (
                              <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white shadow">
                                <Star className="size-3 fill-current" aria-hidden="true" />
                                Principale
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 p-1.5">
                            <IconButton label={`Placer la photo ${i + 1} plus tôt`} disabled={busy || i === 0} onClick={() => imageAction(img, 'up')}>
                              <ArrowUp className="size-4" />
                            </IconButton>
                            <IconButton label={`Placer la photo ${i + 1} plus tard`} disabled={busy || i === project.images.length - 1} onClick={() => imageAction(img, 'down')}>
                              <ArrowDown className="size-4" />
                            </IconButton>
                            <IconButton label={`Choisir la photo ${i + 1} comme photo principale`} disabled={busy || isCover} onClick={() => imageAction(img, 'cover')}>
                              <Star className={`size-4 ${isCover ? 'fill-brand-600 text-brand-600' : ''}`} />
                            </IconButton>
                            <span className="grow" />
                            <IconButton label={`Supprimer la photo ${i + 1}`} disabled={busy} danger onClick={() => setConfirm({ type: 'image', image: img })}>
                              <Trash2 className="size-4" />
                            </IconButton>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </Card>
        </div>
        </div>

        <div className="grid gap-6 lg:sticky lg:top-24">
          <Card title="Publication">
            {!project ? (
              <p className="text-sm text-mist-600">Créez d’abord le projet. Vous pourrez ensuite ajouter des photos et le publier.</p>
            ) : (
              <div className="grid gap-3">
                <p className="text-sm text-mist-600">
                  {project.status === 'published'
                    ? 'Ce projet est visible sur le site, en français, arabe et anglais.'
                    : hasPhotos
                      ? 'Ce projet est un brouillon : il n’est pas visible sur le site.'
                      : 'Ajoutez au moins une photo pour pouvoir publier ce projet.'}
                </p>
                {project.status === 'published' ? (
                  <>
                    <a href={publicUrl} target="_blank" rel="noopener" className={`${btn.base} ${btn.secondary}`}>
                      <ExternalLink className="size-4" aria-hidden="true" />
                      Voir sur le site
                    </a>
                    <button type="button" className={`${btn.base} ${btn.secondary}`} onClick={() => setStatus('draft')} disabled={statusBusy}>
                      <EyeOff className="size-4" aria-hidden="true" />
                      Dépublier
                    </button>
                  </>
                ) : (
                  <button type="button" className={`${btn.base} ${btn.success}`} onClick={() => setStatus('published')} disabled={statusBusy || !hasPhotos}>
                    <Eye className="size-4" aria-hidden="true" />
                    Publier sur le site
                  </button>
                )}
              </div>
            )}
          </Card>
          {project && (
            <Card title="Supprimer">
              <p className="text-sm text-mist-600">Supprime le projet et toutes ses photos. Action définitive.</p>
              <button type="button" className={`${btn.base} ${btn.dangerGhost} mt-4 w-full`} onClick={() => setConfirm({ type: 'project' })}>
                <Trash2 className="size-4" aria-hidden="true" />
                Supprimer le projet
              </button>
            </Card>
          )}
        </div>

      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.type === 'project' ? 'Supprimer ce projet ?' : 'Supprimer cette photo ?'}
        confirmLabel={confirm?.type === 'project' ? 'Supprimer définitivement' : 'Supprimer la photo'}
        busy={confirmBusy}
        onConfirm={runConfirm}
        onCancel={() => setConfirm(null)}
      >
        {confirm?.type === 'project' ? (
          <p>
            « <strong className="text-navy-900">{project?.titleFr}</strong> » et ses {project?.images.length ?? 0} photo(s) seront supprimés du site. Cette action est définitive.
          </p>
        ) : confirm?.type === 'image' ? (
          <div className="flex items-center gap-4">
            <img src={adminMediaUrl(cardKey(confirm.image.key))} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
            <p>La photo sera supprimée du site. Cette action est définitive.</p>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

function IconButton(props: { label: string; disabled?: boolean; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className={`inline-flex size-9 items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${props.danger ? 'text-red-700 hover:bg-red-50' : 'text-mist-600 hover:bg-mist-100 hover:text-navy-900'}`}
    >
      {props.children}
    </button>
  );
}
