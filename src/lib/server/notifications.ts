/**
 * Admin notifications: the notification centre (D1) and the Web Push
 * delivery to the director's devices (docs/PWA_ARCHITECTURE.md).
 *
 * Flow: a customer action is saved first (quote request, review), then
 * notifyAdmin() runs AFTER the answer has been sent to the customer
 * (waitUntil): a push problem can never make a customer's submission fail.
 *
 *  1. The event is recorded in admin_notifications. Its dedupe_key is
 *     unique, so the same event never creates two notifications or pushes.
 *  2. If pushes are enabled for this type, the message is sent to every
 *     active device, with up to 2 retries (2 s, then 6 s) when the push
 *     service is busy (429/5xx). A device the push service no longer knows
 *     (404/410) is deactivated.
 *  3. The result is written on the notification (sent / partial / failed /
 *     no_device / disabled). "sent" means the push service accepted the
 *     message; it is never reported as "read" or "seen".
 * Notification texts are generic: no customer name, phone or message.
 */
import type { Db } from '@/lib/server/admin-projects';
import { allowedEndpoint, endpointService, parseVapidSecret, sendPush, validKeys, type PushMessage, type PushOutcome, type VapidKeys } from '@/lib/push/webpush';

export type NotificationType = 'quote' | 'review' | 'contact' | 'system';
export const NOTIFICATION_TYPES: readonly NotificationType[] = ['quote', 'review', 'contact', 'system'];
export type PushStatus = 'pending' | 'sent' | 'partial' | 'failed' | 'no_device' | 'disabled';

/** Fixed French texts (the administration is in French). Never customer data. */
export const MESSAGES = {
  quote: { title: 'Nouvelle demande de devis', body: 'Vous avez reçu une nouvelle demande de devis sur le site O&H PRO CLIM.' },
  review: { title: 'Nouvel avis client', body: 'Un nouveau client vient de publier un avis sur votre site.' },
  contact: { title: 'Nouveau message', body: 'Vous avez reçu un nouveau message depuis le site.' },
  backupFailed: { title: 'Sauvegarde hebdomadaire échouée', body: 'La sauvegarde automatique de la base de données n’a pas pu être faite. Ouvrez le tableau de bord pour en lancer une.' },
  test: { title: 'Notification de test', body: 'Les notifications fonctionnent sur cet appareil.' },
} as const;

export interface NotifyEvent {
  type: NotificationType;
  title: string;
  body: string;
  /** Protected admin page opened from the notification (must start with /admin). */
  url: string;
  relatedId?: number | null;
  /** Unique key of the event, e.g. "quote:42". */
  dedupeKey: string;
}

export interface PushConfig {
  vapid: VapidKeys | null;
  /** VAPID "sub" claim: the site address (no personal e-mail needed). */
  subject: string;
  /** Local tests only: origin of the fake push service (never in production). */
  testOrigin?: string;
  fetcher?: typeof fetch;
  /** Waits between retries, in ms (shortened by the tests). */
  retryDelays?: number[];
}

/** Reads the push configuration from the Worker environment. */
export function pushConfigFromEnv(env: Record<string, unknown>): PushConfig {
  return {
    vapid: parseVapidSecret(typeof env['VAPID_PRIVATE_KEY'] === 'string' ? env['VAPID_PRIVATE_KEY'] : ''),
    subject: String(env['PUBLIC_SITE_URL'] || 'https://www.ohproclim.com'),
    testOrigin: typeof env['PUSH_TEST_ORIGIN'] === 'string' ? env['PUSH_TEST_ORIGIN'] : '',
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Rows changed by a D1 run() (D1 returns { meta: { changes } }). */
const changes = (r: unknown) => (r as { meta?: { changes?: number } }).meta?.changes ?? 0;
const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Old read notifications are removed after this many days; unread ones are kept. */
export const READ_RETENTION_DAYS = 180;

/** Records the event; returns its id, or null when it already existed (duplicate). */
export async function recordNotification(db: Db, e: NotifyEvent): Promise<number | null> {
  if (!e.url.startsWith('/admin')) throw new Error('notification target must be an admin page');
  const row = await db
    .prepare(
      `INSERT INTO admin_notifications (type, title, body, target_url, related_record_id, dedupe_key)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
    )
    .bind(e.type, e.title.slice(0, 120), e.body.slice(0, 300), e.url, e.relatedId ?? null, e.dedupeKey)
    .first<{ id: number }>();
  return row?.id ?? null;
}

interface SubRow {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface DeliveryReport {
  status: PushStatus;
  sent: number;
  failed: number;
  deactivated: number;
}

/** Sends one message to the given devices with retries; updates each device row. */
export async function deliver(db: Db, subs: SubRow[], message: PushMessage, cfg: PushConfig): Promise<DeliveryReport> {
  if (!cfg.vapid) return { status: 'failed', sent: 0, failed: subs.length, deactivated: 0 };
  if (subs.length === 0) return { status: 'no_device', sent: 0, failed: 0, deactivated: 0 };
  const delays = cfg.retryDelays ?? [2000, 6000];
  let sent = 0;
  let failed = 0;
  let deactivated = 0;
  await Promise.all(
    subs.map(async (s) => {
      let out: PushOutcome | null = null;
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        try {
          if (!allowedEndpoint(s.endpoint, cfg.testOrigin)) {
            out = { ok: false, status: 0, gone: true, retryable: false };
            break;
          }
          out = await sendPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, cfg.vapid!, { subject: cfg.subject, ...(cfg.fetcher ? { fetcher: cfg.fetcher } : {}) });
        } catch (err) {
          // Network error: retry like a busy push service.
          console.warn(`[push] network error to ${endpointService(s.endpoint)}: ${err instanceof Error ? err.message : 'unknown'}`);
          out = { ok: false, status: 0, gone: false, retryable: true };
        }
        if (out.ok || !out.retryable || attempt === delays.length) break;
        await sleep(delays[attempt]!);
      }
      if (out?.ok) {
        sent++;
        await db.prepare('UPDATE push_subscriptions SET last_used_at = ?1, last_status = ?2, failures = 0 WHERE id = ?3').bind(now(), out.status, s.id).run();
      } else {
        failed++;
        const gone = !!out && !out.ok && out.gone;
        if (gone) deactivated++;
        // Never log the endpoint itself (it works like a password for the device).
        console.warn(`[push] delivery failed to ${endpointService(s.endpoint)} (status ${out?.status ?? '?'}${gone ? ', device removed' : ''})`);
        await db
          .prepare('UPDATE push_subscriptions SET last_status = ?1, failures = failures + 1, is_active = CASE WHEN ?2 = 1 OR failures + 1 >= 10 THEN 0 ELSE is_active END WHERE id = ?3')
          .bind(out?.status ?? 0, gone ? 1 : 0, s.id)
          .run();
      }
    }),
  );
  const status: PushStatus = failed === 0 ? 'sent' : sent === 0 ? 'failed' : 'partial';
  return { status, sent, failed, deactivated };
}

export async function activeSubscriptions(db: Db): Promise<SubRow[]> {
  const { results } = await db.prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE is_active = 1 ORDER BY id').all<SubRow>();
  return results;
}

async function pushEnabled(db: Db, type: NotificationType): Promise<boolean> {
  const row = await db.prepare('SELECT push_enabled FROM notification_settings WHERE type = ?1').bind(type).first<{ push_enabled: number }>();
  return row ? row.push_enabled === 1 : true;
}

/**
 * Records the event in the notification centre and pushes it to the devices.
 * Never throws: every failure is logged and written on the notification.
 */
export async function notifyAdmin(db: Db, e: NotifyEvent, cfg: PushConfig): Promise<{ id: number | null; report: DeliveryReport | null }> {
  let id: number | null = null;
  try {
    id = await recordNotification(db, e);
    if (id === null) return { id: null, report: null }; // already notified
    let report: DeliveryReport;
    if (!(await pushEnabled(db, e.type))) report = { status: 'disabled', sent: 0, failed: 0, deactivated: 0 };
    else if (!cfg.vapid) {
      console.error('[push] VAPID_PRIVATE_KEY is not set: notification saved, no push sent');
      report = { status: 'failed', sent: 0, failed: 0, deactivated: 0 };
    } else report = await deliver(db, await activeSubscriptions(db), { title: e.title, body: e.body, url: e.url, tag: e.dedupeKey.replace(':', '-') }, cfg);
    await db
      .prepare('UPDATE admin_notifications SET push_status = ?1, push_sent = ?2, push_failed = ?3, push_attempted_at = ?4 WHERE id = ?5')
      .bind(report.status, report.sent, report.failed, now(), id)
      .run();
    // Housekeeping: drop read notifications older than the retention period.
    await db.prepare(`DELETE FROM admin_notifications WHERE read_at IS NOT NULL AND created_at < strftime('%Y-%m-%dT%H:%M:%SZ','now', ?1)`).bind(`-${READ_RETENTION_DAYS} days`).run();
    return { id, report };
  } catch (err) {
    console.error('[push] notifyAdmin failed', err instanceof Error ? err.message : err);
    if (id !== null) {
      await db.prepare("UPDATE admin_notifications SET push_status = 'failed', push_attempted_at = ?1 WHERE id = ?2").bind(now(), id).run().catch(() => undefined);
    }
    return { id, report: null };
  }
}

// ---------------------------------------------------------------- events

export const quoteEvent = (id: number): NotifyEvent => ({ type: 'quote', ...MESSAGES.quote, url: `/admin/quotes#devis-${id}`, relatedId: id, dedupeKey: `quote:${id}` });
export const reviewEvent = (id: number): NotifyEvent => ({ type: 'review', ...MESSAGES.review, url: `/admin/reviews#avis-${id}`, relatedId: id, dedupeKey: `review:${id}` });
export const backupFailedEvent = (day: string): NotifyEvent => ({ type: 'system', ...MESSAGES.backupFailed, url: '/admin', dedupeKey: `backup-failed:${day}` });

// ---------------------------------------------------------------- centre

export interface AdminNotification {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  url: string;
  relatedId: number | null;
  createdAt: string;
  readAt: string | null;
  pushStatus: PushStatus;
  pushSent: number;
  pushFailed: number;
}

interface NotifRow {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  target_url: string;
  related_record_id: number | null;
  created_at: string;
  read_at: string | null;
  push_status: PushStatus;
  push_sent: number;
  push_failed: number;
}

const toNotification = (r: NotifRow): AdminNotification => ({
  id: r.id,
  type: r.type,
  title: r.title,
  body: r.body,
  url: r.target_url,
  relatedId: r.related_record_id,
  createdAt: r.created_at,
  readAt: r.read_at,
  pushStatus: r.push_status,
  pushSent: r.push_sent,
  pushFailed: r.push_failed,
});

export async function listNotifications(db: Db, opts: { unreadOnly?: boolean; limit?: number } = {}): Promise<{ items: AdminNotification[]; unread: number }> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const [{ results }, count] = await Promise.all([
    (opts.unreadOnly
      ? db.prepare('SELECT * FROM admin_notifications WHERE read_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ?1')
      : db.prepare('SELECT * FROM admin_notifications ORDER BY created_at DESC, id DESC LIMIT ?1')
    )
      .bind(limit)
      .all<NotifRow>(),
    unreadCount(db),
  ]);
  return { items: results.map(toNotification), unread: count };
}

export async function unreadCount(db: Db): Promise<number> {
  return (await db.prepare('SELECT COUNT(*) AS n FROM admin_notifications WHERE read_at IS NULL').first<{ n: number }>())?.n ?? 0;
}

export async function markRead(db: Db, ids: number[] | 'all'): Promise<number> {
  if (ids === 'all') return changes(await db.prepare('UPDATE admin_notifications SET read_at = ?1 WHERE read_at IS NULL').bind(now()).run());
  const clean = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  if (!clean.length) return 0;
  // The ids are passed as one JSON value (json_each): the SQL text never changes.
  const res = await db.prepare('UPDATE admin_notifications SET read_at = ?1 WHERE read_at IS NULL AND id IN (SELECT value FROM json_each(?2))').bind(now(), JSON.stringify(clean)).run();
  return changes(res);
}

/** Deletes READ notifications older than `days` days (unread ones are always kept). */
export async function clearRead(db: Db, days: number): Promise<number> {
  const d = Math.min(Math.max(Math.floor(days), 0), 3650);
  const res = await db.prepare(`DELETE FROM admin_notifications WHERE read_at IS NOT NULL AND created_at <= strftime('%Y-%m-%dT%H:%M:%SZ','now', ?1)`).bind(`-${d} days`).run();
  return changes(res);
}

// ---------------------------------------------------------------- devices

export interface DeviceInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  label: string;
}

/** Validates a subscription sent by the admin page. */
export function parseDevice(raw: unknown, testOrigin = ''): DeviceInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const keys = (r['keys'] ?? {}) as Record<string, unknown>;
  const endpoint = typeof r['endpoint'] === 'string' ? r['endpoint'] : '';
  const p256dh = typeof keys['p256dh'] === 'string' ? keys['p256dh'] : '';
  const auth = typeof keys['auth'] === 'string' ? keys['auth'] : '';
  if (!allowedEndpoint(endpoint, testOrigin) || !validKeys({ p256dh, auth })) return null;
  const label = typeof r['label'] === 'string' ? r['label'].replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80) : '';
  return { endpoint, p256dh, auth, label };
}

/**
 * At most this many devices receive pushes. Each push costs about 1 ms of
 * CPU per device (encryption + signature) and the Workers Free plan allows
 * 10 ms of CPU per request, shared with the quote/review handling itself.
 */
export const MAX_ACTIVE_DEVICES = 5;

export class TooManyDevices extends Error {}

/** Adds the device, or re-activates and updates it when it is already known. */
export async function saveDevice(db: Db, d: DeviceInput): Promise<number> {
  const room = await db
    .prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE is_active = 1 AND endpoint <> ?1')
    .bind(d.endpoint)
    .first<{ n: number }>();
  if ((room?.n ?? 0) >= MAX_ACTIVE_DEVICES) throw new TooManyDevices();
  const row = await db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, device_label) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device_label = excluded.device_label, is_active = 1, failures = 0
       RETURNING id`,
    )
    .bind(d.endpoint, d.p256dh, d.auth, d.label)
    .first<{ id: number }>();
  return row!.id;
}

export async function removeDevice(db: Db, by: { id?: number; endpoint?: string }): Promise<boolean> {
  const res = by.endpoint
    ? await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(by.endpoint).run()
    : await db.prepare('DELETE FROM push_subscriptions WHERE id = ?1').bind(by.id ?? 0).run();
  return changes(res) > 0;
}

export interface Device {
  id: number;
  label: string;
  service: string;
  createdAt: string;
  lastUsedAt: string | null;
  lastStatus: number | null;
  active: boolean;
  /** True for the device that asked (the endpoint is compared server-side, never sent back). */
  current: boolean;
}

export async function listDevices(db: Db, currentEndpoint = ''): Promise<Device[]> {
  const { results } = await db
    .prepare('SELECT id, endpoint, device_label, created_at, last_used_at, last_status, is_active FROM push_subscriptions ORDER BY is_active DESC, created_at DESC')
    .all<{ id: number; endpoint: string; device_label: string; created_at: string; last_used_at: string | null; last_status: number | null; is_active: number }>();
  return results.map((r) => ({
    id: r.id,
    label: r.device_label || 'Appareil',
    service: endpointService(r.endpoint),
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
    lastStatus: r.last_status,
    active: r.is_active === 1,
    current: !!currentEndpoint && r.endpoint === currentEndpoint,
  }));
}

export async function getSettings(db: Db): Promise<Record<NotificationType, boolean>> {
  const { results } = await db.prepare('SELECT type, push_enabled FROM notification_settings').all<{ type: NotificationType; push_enabled: number }>();
  const out = { quote: true, review: true, contact: true, system: true };
  for (const r of results) out[r.type] = r.push_enabled === 1;
  return out;
}

export async function saveSettings(db: Db, s: Partial<Record<NotificationType, boolean>>): Promise<void> {
  const stmts = NOTIFICATION_TYPES.filter((t) => typeof s[t] === 'boolean').map((t) =>
    db.prepare('INSERT INTO notification_settings (type, push_enabled) VALUES (?1, ?2) ON CONFLICT (type) DO UPDATE SET push_enabled = excluded.push_enabled').bind(t, s[t] ? 1 : 0),
  );
  if (stmts.length) await db.batch(stmts);
}
