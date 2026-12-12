/**
 * The company stamp printed in « Cachet et signature » on devis and factures.
 * Pure rules, shared by the admin page (preparing the picture) and the server.
 */
export const STAMP = {
  /** Long side of the picture kept (px): sharp when printed ~4 cm wide. */
  maxSide: 800,
  minSide: 80,
  /** Size of the PNG sent by the browser. */
  maxBytes: 1_500_000,
  /** File chosen by the admin, before it is reduced. */
  maxSourceBytes: 15_000_000,
} as const;

/**
 * Background removal for a stamp photographed or scanned on white paper:
 * the opacity of a pixel from its lightness (lightest channel ≥ 235 → fully
 * transparent, ≤ 170 → fully kept, in between a smooth edge).
 */
export function stampAlpha(r: number, g: number, b: number): number {
  const light = Math.min(r, g, b);
  if (light >= 235) return 0;
  if (light <= 170) return 255;
  return Math.round(((235 - light) / (235 - 170)) * 255);
}

/** Smallest box holding every visible pixel (alpha > 8), to crop empty margins. */
export function opaqueBox(alpha: (x: number, y: number) => number, width: number, height: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha(x, y) > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
