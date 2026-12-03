/**
 * Fixed-window rate limiting stored in D1 (table `rate_limits`).
 * One row per action + subject + time window; expired rows are purged on
 * the fly. Costs one or two D1 writes per check (free plan: 100,000/day).
 */
import type { Db } from '@/lib/server/admin-projects';

export interface Limit {
  /** e.g. 'review-ip-10m' */
  action: string;
  max: number;
  windowSeconds: number;
}

/** Counts one attempt for each limit; false as soon as one is exceeded. */
export async function consume(db: Db, subject: string, limits: Limit[], nowSeconds = Math.floor(Date.now() / 1000)): Promise<boolean> {
  await db.prepare('DELETE FROM rate_limits WHERE expires_at < ?1').bind(nowSeconds).run();
  let allowed = true;
  for (const l of limits) {
    const windowStart = nowSeconds - (nowSeconds % l.windowSeconds);
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (bucket, count, expires_at) VALUES (?1, 1, ?2)
         ON CONFLICT (bucket) DO UPDATE SET count = count + 1
         RETURNING count`,
      )
      .bind(`${l.action}:${subject}:${windowStart}`, windowStart + l.windowSeconds)
      .first<{ count: number }>();
    if ((row?.count ?? Infinity) > l.max) allowed = false;
  }
  return allowed;
}

/** Salted SHA-256 of the client IP: the raw IP is never stored. */
export async function hashIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
