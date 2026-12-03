/**
 * Duplicate-review fingerprint stored in `testimonials.content_hash` (UNIQUE).
 * Same name + same text (ignoring letter case and extra spaces) → same hash
 * → the second copy is rejected.
 *
 * Shared by the legacy migration script and the review API (Phase 6).
 * No runtime imports: also loaded by Node scripts.
 */
export function normalizeForHash(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export async function reviewContentHash(name: string, body: string): Promise<string> {
  const data = new TextEncoder().encode(`${normalizeForHash(name)}\n${normalizeForHash(body)}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
