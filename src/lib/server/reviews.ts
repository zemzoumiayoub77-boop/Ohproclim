/**
 * Customer reviews: public submission and administrator moderation (D1).
 * Reviews are published immediately (business requirement); the admin can
 * hide or delete them afterwards. All queries are prepared statements.
 */
import type { ReviewInput } from '@/lib/reviews/review-input';
import { reviewContentHash } from '@/lib/review-hash';
import type { Db } from '@/lib/server/admin-projects';
import { AdminError } from '@/lib/server/admin-projects';

export type ReviewStatus = 'published' | 'hidden';

export class DuplicateReviewError extends Error {}

export async function createReview(db: Db, v: ReviewInput, ipHash: string | null): Promise<{ id: number }> {
  const hash = await reviewContentHash(v.name, v.body);
  try {
    const row = await db
      .prepare(
        `INSERT INTO testimonials (name, city, rating, body, lang, status, source, content_hash, ip_hash)
         VALUES (?1, ?2, ?3, ?4, ?5, 'published', 'web', ?6, ?7) RETURNING id`,
      )
      .bind(v.name, v.city, v.rating, v.body, v.lang, hash, ipHash)
      .first<{ id: number }>();
    if (!row) throw new Error('insert returned no row');
    return row;
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) throw new DuplicateReviewError();
    throw err;
  }
}

export interface AdminReview {
  id: number;
  name: string;
  city: string | null;
  rating: number;
  body: string;
  lang: string;
  status: ReviewStatus;
  source: string;
  createdAt: string;
}

export async function listAllReviews(db: Db, limit = 500): Promise<AdminReview[]> {
  const { results } = await db
    .prepare('SELECT id, name, city, rating, body, lang, status, source, created_at FROM testimonials ORDER BY created_at DESC, id DESC LIMIT ?1')
    .bind(limit)
    .all<{ id: number; name: string; city: string | null; rating: number; body: string; lang: string; status: ReviewStatus; source: string; created_at: string }>();
  return results.map((r) => ({ id: r.id, name: r.name, city: r.city, rating: r.rating, body: r.body, lang: r.lang, status: r.status, source: r.source, createdAt: r.created_at }));
}

async function assertReview(db: Db, id: number): Promise<void> {
  const row = await db.prepare('SELECT id FROM testimonials WHERE id = ?1').bind(id).first<{ id: number }>();
  if (!row) throw new AdminError(404, 'Cet avis n’existe pas ou a déjà été supprimé.');
}

export async function setReviewStatus(db: Db, id: number, status: ReviewStatus): Promise<void> {
  await assertReview(db, id);
  await db.prepare('UPDATE testimonials SET status = ?2 WHERE id = ?1').bind(id, status).run();
}

export async function deleteReview(db: Db, id: number): Promise<void> {
  await assertReview(db, id);
  await db.prepare('DELETE FROM testimonials WHERE id = ?1').bind(id).run();
}
