/**
 * Browser side of « Télécharger le PDF » and « Envoyer sur WhatsApp » on the
 * printable devis / facture page.
 *
 *  1. The document is drawn into a canvas by html2canvas-pro (loaded only
 *     when the button is pressed) from a copy laid out 794 px wide (A4 at
 *     96 dpi), so it has its computer layout even on a phone. No frame is
 *     loaded from the server (the CSP forbids frames).
 *  2. The picture is cut into A4 pages between two lines and put in a PDF
 *     (src/lib/invoices/pdf.ts). Everything happens on the device.
 *  3. WhatsApp: on a phone, the share sheet opens with the PDF attached
 *     (choose WhatsApp, then the client). Where files cannot be shared (most
 *     computers), the PDF is downloaded and WhatsApp opens on the client's
 *     number with a message: attach the downloaded PDF there.
 */
import { jpegsToPdf, pageCuts, waNumber, type JpegPage } from '@/lib/invoices/pdf';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = Math.round((A4_WIDTH_PX * 297) / 210);
const MARGIN_PX = Math.round((A4_WIDTH_PX * 12) / 210);
const SCALE = 2;
/** Up to 12 % too long: shrunk to one page rather than cut. */
const FIT_ONE_PAGE = 1.12;

async function renderPdf(): Promise<Blob> {
  const el = document.querySelector<HTMLElement>('[data-invoice]');
  if (!el) throw new Error('document');
  await document.fonts?.ready;
  const { default: html2canvas } = await import('html2canvas-pro');
  // html2canvas draws a copy of the page laid out 794 px wide; data-pdf gives
  // the copy the A4 look (no shadow, no buttons) even on a phone. The places
  // where a page may end are measured on that copy.
  let breaks: number[] = [];
  let contentEnd = 0;
  const canvas = await html2canvas(el, {
    scale: SCALE,
    backgroundColor: '#ffffff',
    logging: false,
    windowWidth: A4_WIDTH_PX,
    width: A4_WIDTH_PX,
    onclone: (doc) => {
      doc.documentElement.setAttribute('data-pdf', '');
      // The canvas ignores OpenType features (tabular digits, stylistic sets):
      // lay the copy out without them, so each word is as wide as it is drawn.
      const style = doc.createElement('style');
      style.textContent = '[data-invoice], [data-invoice] * { font-feature-settings: normal !important; font-variant-numeric: normal !important; font-kerning: normal; }';
      doc.head.appendChild(style);
      const copy = doc.querySelector<HTMLElement>('[data-invoice]');
      if (!copy) return;
      copy.style.width = `${A4_WIDTH_PX}px`;
      // html2canvas draws non-breaking spaces (thousands « 5 000 », before « DH »)
      // with no width, so digits ran into « DH ». Plain spaces instead, the
      // amount kept on one line.
      const tw = doc.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!/[\u00a0\u202f\u2009]/.test(n.textContent ?? '')) continue;
        n.textContent = n.textContent!.replace(/[\u00a0\u202f\u2009]/g, ' ');
        if (n.parentElement) n.parentElement.style.whiteSpace = 'nowrap';
      }
      const top = copy.getBoundingClientRect().top;
      const bottom = (n: Element) => Math.round(n.getBoundingClientRect().bottom - top);
      breaks = [...copy.querySelectorAll(':scope > *, tr, header, section, p, footer, dl > div')].map(bottom);
      // End of the last block: the page's bottom padding alone must not make an empty page.
      contentEnd = Math.max(0, ...[...copy.children].map(bottom));
    },
  });
  const totalCss = Math.min(canvas.height / SCALE, contentEnd ? contentEnd + 8 : Infinity);
  // A document just a little too long for one page (e.g. only the footer
  // would go to page 2) is shrunk slightly to fit on one page instead.
  const firstRoom = A4_HEIGHT_PX - MARGIN_PX;
  const fitOne = totalCss > firstRoom && totalCss <= firstRoom * FIT_ONE_PAGE;
  const starts = fitOne ? [0] : pageCuts(totalCss, firstRoom, breaks, A4_HEIGHT_PX - 2 * MARGIN_PX);
  const pages: JpegPage[] = [];
  for (let i = 0; i < starts.length; i++) {
    const from = starts[i]!;
    const to = Math.min(starts[i + 1] ?? totalCss, totalCss);
    const page = document.createElement('canvas');
    page.width = A4_WIDTH_PX * SCALE;
    page.height = A4_HEIGHT_PX * SCALE;
    const ctx = page.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, page.width, page.height);
    const y = i === 0 ? 0 : MARGIN_PX; // the first page already has the document's own top margin
    const w = Math.min(canvas.width, page.width);
    const k = fitOne ? firstRoom / totalCss : 1;
    const x = ((1 - k) * w) / 2; // centred when shrunk
    ctx.drawImage(canvas, 0, from * SCALE, w, (to - from) * SCALE, x, y * SCALE, w * k, (to - from) * SCALE * k);
    const blob = await new Promise<Blob>((r, j) => page.toBlob((b) => (b ? r(b) : j(new Error('jpeg'))), 'image/jpeg', 0.9));
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: page.width, height: page.height });
  }
  const bytes = jpegsToPdf(pages, document.title);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
}

function download(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export function setupDocActions() {
  const root = document.querySelector<HTMLElement>('[data-doc-actions]');
  if (!root) return;
  const { filename = 'document.pdf', phone = '', message = '', sentUrl = '' } = root.dataset;
  // A devis answering a website request: once sent, the request is « Terminée ».
  const markSent = async (): Promise<string> => {
    if (!sentUrl) return '';
    try {
      const r = await fetch(sentUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const out = (await r.json()) as { requestDone?: boolean };
      return r.ok && out.requestDone ? ' La demande du client est passée en « Terminée ».' : '';
    } catch {
      return '';
    }
  };
  const status = root.querySelector<HTMLElement>('[data-doc-status]')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[data-action]')];
  const say = (text: string, error = false) => {
    status.textContent = text;
    status.className = `col-span-2 w-full text-center text-sm font-medium ${error ? 'text-red-700' : 'text-mist-700'}`;
  };
  let cached: Blob | null = null;
  const pdf = async () => (cached ??= await renderPdf());

  for (const b of buttons) {
    b.addEventListener('click', async () => {
      buttons.forEach((x) => (x.disabled = true));
      say('Préparation du PDF…');
      try {
        const blob = await pdf();
        if (b.dataset.action === 'download') {
          download(blob, filename);
          say(`PDF téléchargé : ${filename}`);
          return;
        }
        const file = new File([blob], filename, { type: 'application/pdf' });
        if (navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: filename, text: message });
            say(`Choisissez WhatsApp puis le client dans la liste.${await markSent()}`);
          } catch (e) {
            if ((e as Error).name !== 'AbortError') throw e;
            say('');
          }
          return;
        }
        // Computer: download, then open the conversation with the client.
        download(blob, filename);
        const n = waNumber(phone);
        window.open(`https://wa.me/${n}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
        say(`PDF téléchargé (${filename}). Dans WhatsApp, joignez-le au message avec le trombone 📎${n ? '' : ' (aucun téléphone valide pour ce client : choisissez la conversation)'}.${await markSent()}`);
      } catch (e) {
        console.error(e);
        say('Le PDF n’a pas pu être préparé. Utilisez « Imprimer » puis « Enregistrer en PDF ».', true);
      } finally {
        buttons.forEach((x) => (x.disabled = false));
      }
    });
  }
}
