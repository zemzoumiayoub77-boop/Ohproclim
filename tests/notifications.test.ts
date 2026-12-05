import { beforeEach, describe, expect, it } from 'vitest';
import { b64urlEncode, generateVapidKeys, type VapidKeys } from '@/lib/push/webpush';
import {
  clearRead,
  getSettings,
  listDevices,
  listNotifications,
  markRead,
  MESSAGES,
  notifyAdmin,
  parseDevice,
  quoteEvent,
  removeDevice,
  reviewEvent,
  saveDevice,
  saveSettings,
  TooManyDevices,
  unreadCount,
  type PushConfig,
} from '@/lib/server/notifications';
import type { Db } from '@/lib/server/admin-projects';
import { testDb } from './helpers/d1-sqlite';

let db: Db;
let raw: ReturnType<typeof testDb>['raw'];
let vapid: VapidKeys;
const calls: { url: string; headers: Headers }[] = [];
let answers: Record<string, number[]> = {};

const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  calls.push({ url: req.url, headers: req.headers });
  const queue = answers[req.url] ?? [201];
  const status = queue.length > 1 ? queue.shift()! : queue[0]!;
  return new Response(null, { status });
}) as typeof fetch;

const cfg = (): PushConfig => ({ vapid, subject: 'https://www.ohproclim.com', fetcher, retryDelays: [1, 1] });

async function device(n: number) {
  const ua = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`,
    keys: { p256dh: b64urlEncode((await crypto.subtle.exportKey('raw', ua.publicKey)) as ArrayBuffer), auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))) },
    label: `Téléphone ${n}`,
  };
}

beforeEach(async () => {
  ({ d1: db, raw } = testDb());
  vapid ??= await generateVapidKeys();
  calls.length = 0;
  answers = {};
});

describe('notification centre', () => {
  it('records an event once, even if it is reported twice', async () => {
    const a = await notifyAdmin(db, quoteEvent(7), cfg());
    const b = await notifyAdmin(db, quoteEvent(7), cfg());
    expect(a.id).toBeGreaterThan(0);
    expect(b).toEqual({ id: null, report: null });
    const { items, unread } = await listNotifications(db);
    expect(items).toHaveLength(1);
    expect(unread).toBe(1);
    expect(items[0]).toMatchObject({ type: 'quote', title: MESSAGES.quote.title, url: '/admin/quotes#devis-7', relatedId: 7, pushStatus: 'no_device' });
  });

  it('never puts customer details in the texts', () => {
    for (const e of [quoteEvent(1), reviewEvent(1)]) expect(`${e.title} ${e.body}`).not.toMatch(/\d{6,}|@/);
  });

  it('marks read (some or all) and clears only old read notifications', async () => {
    for (const id of [1, 2, 3]) await notifyAdmin(db, quoteEvent(id), cfg());
    const { items } = await listNotifications(db);
    expect(await markRead(db, [items[0]!.id, 999999, -1])).toBe(1);
    expect(await unreadCount(db)).toBe(2);
    expect((await listNotifications(db, { unreadOnly: true })).items).toHaveLength(2);
    expect(await markRead(db, 'all')).toBe(2);
    expect(await unreadCount(db)).toBe(0);
    // Make one notification 40 days old: only it is cleared with "older than 30 days".
    raw.exec(`UPDATE admin_notifications SET created_at = strftime('%Y-%m-%dT%H:%M:%SZ','now','-40 days') WHERE id = ${items[2]!.id}`);
    expect(await clearRead(db, 30)).toBe(1);
    expect((await listNotifications(db)).items).toHaveLength(2);
  });

  it('keeps unread notifications when clearing', async () => {
    await notifyAdmin(db, reviewEvent(4), cfg());
    raw.exec(`UPDATE admin_notifications SET created_at = '2020-01-01T00:00:00Z'`);
    expect(await clearRead(db, 0)).toBe(0);
    expect(await unreadCount(db)).toBe(1);
  });

  it('refuses a target outside the admin', async () => {
    const r = await notifyAdmin(db, { ...quoteEvent(9), url: 'https://evil.example' }, cfg());
    expect(r.id).toBeNull();
    expect(await unreadCount(db)).toBe(0);
  });
});

describe('push delivery', () => {
  it('sends to every active device and records the result', async () => {
    for (const n of [1, 2]) await saveDevice(db, parseDevice(await device(n))!);
    const r = await notifyAdmin(db, quoteEvent(1), cfg());
    expect(r.report).toMatchObject({ status: 'sent', sent: 2, failed: 0 });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.headers.get('topic')).toBe('quote-1');
    const n = (await listNotifications(db)).items[0]!;
    expect(n).toMatchObject({ pushStatus: 'sent', pushSent: 2, pushFailed: 0 });
    const devices = await listDevices(db);
    expect(devices.every((d) => d.active && d.lastUsedAt && d.lastStatus === 201)).toBe(true);
  });

  it('deactivates a device the push service no longer knows (410) and keeps the others', async () => {
    const d1 = await device(1);
    const d2 = await device(2);
    await saveDevice(db, parseDevice(d1)!);
    await saveDevice(db, parseDevice(d2)!);
    answers[d1.endpoint] = [410];
    const r = await notifyAdmin(db, reviewEvent(3), cfg());
    expect(r.report).toMatchObject({ status: 'partial', sent: 1, failed: 1, deactivated: 1 });
    const devices = await listDevices(db);
    expect(devices.find((d) => d.label === 'Téléphone 1')?.active).toBe(false);
    expect(devices.find((d) => d.label === 'Téléphone 2')?.active).toBe(true);
    // The next event only goes to the remaining device.
    calls.length = 0;
    await notifyAdmin(db, reviewEvent(4), cfg());
    expect(calls.map((c) => c.url)).toEqual([d2.endpoint]);
  });

  it('retries a busy push service, then succeeds', async () => {
    const d = await device(1);
    await saveDevice(db, parseDevice(d)!);
    answers[d.endpoint] = [503, 429, 201];
    const r = await notifyAdmin(db, quoteEvent(5), cfg());
    expect(r.report?.status).toBe('sent');
    expect(calls).toHaveLength(3);
  });

  it('reports failure honestly (still saved in the centre) after the retries', async () => {
    const d = await device(1);
    await saveDevice(db, parseDevice(d)!);
    answers[d.endpoint] = [500];
    const r = await notifyAdmin(db, quoteEvent(6), cfg());
    expect(r.report).toMatchObject({ status: 'failed', sent: 0, failed: 1 });
    expect(calls).toHaveLength(3); // 1 try + 2 retries
    expect((await listNotifications(db)).items[0]).toMatchObject({ pushStatus: 'failed' });
    expect((await listDevices(db))[0]!.active).toBe(true); // a server error does not remove the device
  });

  it('does not throw when the push service cannot be reached', async () => {
    const d = await device(1);
    await saveDevice(db, parseDevice(d)!);
    const broken = (async () => {
      throw new TypeError('network down');
    }) as typeof fetch;
    const r = await notifyAdmin(db, quoteEvent(8), { ...cfg(), fetcher: broken });
    expect(r.report?.status).toBe('failed');
    expect(await unreadCount(db)).toBe(1);
  });

  it('saves the notification but sends nothing when VAPID is not configured', async () => {
    await saveDevice(db, parseDevice(await device(1))!);
    const r = await notifyAdmin(db, quoteEvent(10), { ...cfg(), vapid: null });
    expect(r.report?.status).toBe('failed');
    expect(calls).toHaveLength(0);
    expect(await unreadCount(db)).toBe(1);
  });

  it('respects the per-type settings', async () => {
    await saveDevice(db, parseDevice(await device(1))!);
    await saveSettings(db, { review: false });
    expect(await getSettings(db)).toEqual({ quote: true, review: false, contact: true, system: true });
    const r = await notifyAdmin(db, reviewEvent(11), cfg());
    expect(r.report?.status).toBe('disabled');
    expect(calls).toHaveLength(0);
    expect(await unreadCount(db)).toBe(1); // still in the centre
  });
});

describe('devices', () => {
  it('validates what the browser sends', async () => {
    const d = await device(1);
    expect(parseDevice(d)).toMatchObject({ endpoint: d.endpoint, label: 'Téléphone 1' });
    expect(parseDevice({ ...d, endpoint: 'https://evil.example/x' })).toBeNull();
    expect(parseDevice({ ...d, keys: { p256dh: 'x', auth: d.keys.auth } })).toBeNull();
    expect(parseDevice(null)).toBeNull();
    expect(parseDevice({ ...d, label: '<b>Mon\u0000 téléphone</b>' })?.label).toBe('bMon téléphone/b');
  });

  it('accepts at most 5 active devices (CPU limit of the free plan), but always refreshes a known one', async () => {
    const ds = [];
    for (let n = 1; n <= 5; n++) {
      const d = await device(n);
      ds.push(d);
      await saveDevice(db, parseDevice(d)!);
    }
    await expect(saveDevice(db, parseDevice(await device(6))!)).rejects.toBeInstanceOf(TooManyDevices);
    await expect(saveDevice(db, parseDevice({ ...ds[0]!, label: 'renommé' })!)).resolves.toBeGreaterThan(0);
    raw.exec('UPDATE push_subscriptions SET is_active = 0 WHERE id = 1');
    await expect(saveDevice(db, parseDevice(await device(7))!)).resolves.toBeGreaterThan(0);
  });

  it('updates a known device instead of duplicating it, and removes it', async () => {
    const d = await device(1);
    const id1 = await saveDevice(db, parseDevice(d)!);
    raw.exec('UPDATE push_subscriptions SET is_active = 0');
    const id2 = await saveDevice(db, parseDevice({ ...d, label: 'Nouveau nom' })!);
    expect(id2).toBe(id1);
    const list = await listDevices(db, d.endpoint);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ label: 'Nouveau nom', active: true, current: true, service: 'Google (Chrome / Android)' });
    expect(JSON.stringify(list)).not.toContain(d.endpoint); // never sent back to the page
    expect(await removeDevice(db, { endpoint: d.endpoint })).toBe(true);
    expect(await listDevices(db)).toHaveLength(0);
  });
});
