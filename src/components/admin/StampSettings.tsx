/**
 * Factures › Réglages › Cachet de l'entreprise: a photo of the stamp, made
 * ready on the device (reduced, white paper made transparent, empty margins
 * cropped), then kept in the private bucket. Printed in « Cachet et
 * signature » on every facture and in its PDF (devis are not stamped).
 */
import { useEffect, useState } from 'react';
import { ImageUp, Save, Stamp as StampIcon, Trash2, X } from 'lucide-react';
import { opaqueBox, STAMP, stampAlpha } from '@/lib/invoices/stamp';
import { api, ApiError, uploadForm } from './api';
import { btn, ConfirmDialog, Notice, type NoticeState } from './ui';

export interface StampView {
  url: string;
  width: number;
  height: number;
}

/** Reduced PNG of the stamp; white background removed if asked. */
async function prepare(file: File, clearWhite: boolean): Promise<Blob> {
  if (file.size > STAMP.maxSourceBytes) throw new Error('Photo trop lourde (15 Mo au plus).');
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Cette image ne peut pas être lue. Choisissez une photo JPEG ou PNG.');
  }
  // Cleaned and cropped on a working copy (2000 px at most), reduced after
  // cropping so the stamp itself keeps up to 800 px.
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  if (clearWhite) for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.min(d[i + 3]!, stampAlpha(d[i]!, d[i + 1]!, d[i + 2]!));
  ctx.putImageData(img, 0, 0);
  const box = opaqueBox((x, y) => d[(y * w + x) * 4 + 3]!, w, h);
  if (!box) throw new Error('Aucun cachet visible sur la photo. Décochez « Enlever le fond blanc » ou prenez une photo plus contrastée.');
  const pad = 4;
  const fit = Math.min(1, (STAMP.maxSide - 2 * pad) / Math.max(box.w, box.h));
  const bw = Math.max(1, Math.round(box.w * fit));
  const bh = Math.max(1, Math.round(box.h * fit));
  const out = document.createElement('canvas');
  out.width = bw + 2 * pad;
  out.height = bh + 2 * pad;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(c, box.x, box.y, box.w, box.h, pad, pad, bw, bh);
  if (Math.max(out.width, out.height) < STAMP.minSide) throw new Error('Cachet trop petit sur la photo : approchez-vous et reprenez la photo.');
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
  if (!blob) throw new Error('L’image n’a pas pu être préparée.');
  if (blob.size > STAMP.maxBytes) throw new Error('Image encore trop lourde : recadrez la photo autour du cachet.');
  return blob;
}

const checker = 'bg-[conic-gradient(#eef2f7_25%,#fff_0_50%,#eef2f7_0_75%,#fff_0)] bg-[length:16px_16px]';

export default function StampSettings({ initial }: { initial: StampView | null }) {
  const [stamp, setStamp] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [clearWhite, setClearWhite] = useState(true);
  const [draft, setDraft] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);

  useEffect(() => {
    if (!file) return;
    let url = '';
    let live = true;
    setNotice(null);
    prepare(file, clearWhite)
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setDraft({ blob, url });
      })
      .catch((e: Error) => {
        if (!live) return;
        setDraft(null);
        setNotice({ kind: 'error', text: e.message });
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, clearWhite]);

  async function save() {
    if (!draft) return;
    setBusy(true);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('stamp', new File([draft.blob], 'cachet.png', { type: 'image/png' }));
      const out = await uploadForm<{ stamp: StampView }>('/api/admin/invoices/stamp', form, () => {});
      setStamp(out.stamp);
      setFile(null);
      setDraft(null);
      setNotice({ kind: 'success', text: 'Cachet enregistré : il est imprimé sur les factures.' });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api('DELETE', '/api/admin/invoices/stamp');
      setStamp(null);
      setConfirm(false);
      setNotice({ kind: 'success', text: 'Cachet supprimé : la case reste vide pour le tampon à la main.' });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as ApiError).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-3xl bg-white p-5 shadow-card ring-1 ring-mist-200/80 sm:p-6" aria-labelledby="stamp-title" data-stamp-settings>
      <h2 id="stamp-title" className="flex items-center gap-2 text-lg font-bold">
        <StampIcon className="size-5 text-brand-600" aria-hidden="true" />
        Cachet de l’entreprise
      </h2>
      <p className="mt-1 text-sm text-mist-600">
        Imprimé dans la case « Cachet et signature » des factures et dans leurs PDF (les devis n’ont pas cette case). Prenez une photo nette du cachet tamponné sur une feuille blanche, bien à plat et bien éclairée.
      </p>
      <div className="mt-4">
        <Notice notice={notice} onClose={() => setNotice(null)} />
      </div>

      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <div>
          <p className="text-sm font-semibold">{draft ? 'Aperçu du nouveau cachet' : 'Cachet actuel'}</p>
          <div className={`mt-2 flex h-40 items-center justify-center rounded-2xl p-3 ring-1 ring-mist-200 ${checker}`}>
            {draft ? (
              <img src={draft.url} alt="Aperçu du nouveau cachet" className="max-h-full max-w-full object-contain" />
            ) : stamp ? (
              <img src={stamp.url} alt="Cachet de l’entreprise" className="max-h-full max-w-full object-contain" />
            ) : (
              <p className="px-4 text-center text-sm text-mist-500">Aucun cachet : la case reste vide pour le tampon à la main.</p>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <label className={`${btn.base} ${btn.secondary} cursor-pointer self-start`}>
            <ImageUp className="size-4" aria-hidden="true" />
            {stamp ? 'Changer le cachet' : 'Choisir une photo du cachet'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Photo du cachet"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 rounded" checked={clearWhite} onChange={(e) => setClearWhite(e.target.checked)} />
            <span>Enlever le fond blanc (le papier devient transparent)</span>
          </label>
          {draft && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${btn.base} ${btn.primary}`} disabled={busy} onClick={() => void save()}>
                <Save className="size-4" aria-hidden="true" />
                {busy ? 'Enregistrement…' : 'Enregistrer le cachet'}
              </button>
              <button
                type="button"
                className={`${btn.base} ${btn.secondary}`}
                disabled={busy}
                onClick={() => {
                  setFile(null);
                  setDraft(null);
                }}
              >
                <X className="size-4" aria-hidden="true" />
                Annuler
              </button>
            </div>
          )}
          {stamp && !draft && (
            <button type="button" className={`${btn.base} ${btn.dangerGhost} self-start`} disabled={busy} onClick={() => setConfirm(true)}>
              <Trash2 className="size-4" aria-hidden="true" />
              Supprimer le cachet
            </button>
          )}
          <p className="text-xs text-mist-500">Gardez aussi la photo d’origine : le cachet n’est pas dans la sauvegarde hebdomadaire de la base.</p>
        </div>
      </div>

      <ConfirmDialog open={confirm} title="Supprimer le cachet ?" confirmLabel="Supprimer le cachet" busy={busy} onConfirm={() => void remove()} onCancel={() => setConfirm(false)}>
        Les factures seront imprimées avec une case vide, pour le tampon à la main.
      </ConfirmDialog>
    </section>
  );
}
