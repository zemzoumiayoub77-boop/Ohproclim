/**
 * Work that runs after the answer has been sent (Cloudflare waitUntil), so
 * the visitor never waits for it and its failure never changes the answer.
 */
import { getDb, getEnv } from '@/lib/server/env';
import { notifyAdmin, pushConfigFromEnv, type NotifyEvent } from '@/lib/server/notifications';

type Locals = { cfContext?: { waitUntil(p: Promise<unknown>): void } };

export function afterResponse(locals: unknown, work: Promise<unknown>): void {
  const safe = work.catch((err: unknown) => console.error('[after-response] failed', err instanceof Error ? err.message : err));
  const ctx = (locals as Locals | undefined)?.cfContext;
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(safe);
  // Without an execution context (never on Cloudflare) the promise simply runs on.
}

/** Notifies the director (notification centre + push) after the response. */
export function notifyAfterResponse(locals: unknown, event: NotifyEvent): void {
  afterResponse(locals, notifyAdmin(getDb(), event, pushConfigFromEnv(getEnv() as unknown as Record<string, unknown>)));
}
