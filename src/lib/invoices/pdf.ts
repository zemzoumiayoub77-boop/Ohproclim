/**
 * Smallest possible PDF writer: one JPEG image per A4 page, nothing else.
 * Used in the browser to turn the printed devis / facture (drawn into a
 * canvas) into a PDF file that can be shared on WhatsApp. No library, no
 * external service: the PDF is made on the device.
 */
export const A4_PT = { width: 595.28, height: 841.89 } as const;

export interface JpegPage {
  /** JPEG file bytes. */
  jpeg: Uint8Array;
  /** Pixel size of the image. */
  width: number;
  height: number;
}

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/** PDF bytes: each image fills one A4 page. */
export function jpegsToPdf(pages: JpegPage[], title = ''): Uint8Array {
  if (!pages.length) throw new Error('No page.');
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (b: Uint8Array) => {
    parts.push(b);
    size += b.length;
  };
  const obj = (n: number, body: (Uint8Array | string)[]) => {
    offsets[n] = size;
    push(latin1(`${n} 0 obj\n`));
    for (const b of body) push(typeof b === 'string' ? latin1(b) : b);
    push(latin1('\nendobj\n'));
  };
  push(latin1('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  // 1 catalog, 2 pages, 3 info, then 3 objects per page: page, content, image.
  const pageIds = pages.map((_, i) => 4 + i * 3);
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2, [`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`]);
  // Title as UTF-16BE hex (accents and Arabic names stay readable).
  const hex = Array.from(title, (c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  obj(3, [`<< /Title <FEFF${hex}> /Producer (O&H PRO CLIM admin) >>`]);
  const { width: W, height: H } = A4_PT;
  pages.forEach((p, i) => {
    const id = pageIds[i]!;
    const draw = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(id, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`]);
    obj(id + 1, [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`]);
    obj(id + 2, [`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream']);
  });
  const count = 4 + pages.length * 3;
  const xref = size;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(latin1(`${table}trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(size);
  let at = 0;
  for (const b of parts) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

/**
 * Where to cut a document `total` px tall into pages of `pageHeight` px,
 * preferring the bottom of a block (`breaks`: bottoms of table rows,
 * paragraphs…) so that no line of text is cut in two. Returns the start of
 * each page. `firstOffset`: room taken on the next pages by the top margin.
 */
export function pageCuts(total: number, pageHeight: number, breaks: number[], nextPageRoom = pageHeight): number[] {
  const starts = [0];
  const sorted = [...new Set(breaks)].filter((b) => b > 0 && b < total).sort((a, b) => a - b);
  let start = 0;
  let room = pageHeight;
  while (total - start > room) {
    const limit = start + room;
    const best = sorted.filter((b) => b > start + room * 0.5 && b <= limit).pop();
    start = best ?? limit;
    starts.push(start);
    room = nextPageRoom;
  }
  return starts;
}

/** Client phone → digits for wa.me ("06 12 34 56 78" → "212612345678"); '' if unusable. */
export function waNumber(phone: string): string {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^0[5-7]\d{8}$/.test(d)) d = `212${d.slice(1)}`;
  return d.length >= 8 && d.length <= 15 ? d : '';
}
