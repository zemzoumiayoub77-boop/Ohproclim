/**
 * Browser side of the admin app (PWA): service worker registration,
 * install detection and Web Push subscription.
 * Nothing here runs on the public website.
 */
import { api } from './api';

export const SW_URL = '/pwa/admin-sw.js';
export const SW_SCOPE = '/admin';

/** Registers (or returns) the admin service worker. Null if not supported. */
export async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  } catch (err) {
    console.warn('[admin] service worker registration failed', err);
    return null;
  }
}

export type Platform = 'ios' | 'android' | 'desktop';

export function platform(): Platform {
  const ua = navigator.userAgent;
  // iPadOS 13+ reports itself as a Mac with touch.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/** The page runs as the installed app (home-screen / desktop window). */
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** A readable name for this device, e.g. "iPhone · Safari". Not personal data. */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Macintosh/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'Appareil';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'navigateur';
  return `${os} · ${browser}${isStandalone() ? ' (application)' : ''}`;
}

export function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sameKey(sub: PushSubscription, publicKey: string): boolean {
  const k = sub.options?.applicationServerKey;
  if (!k) return true; // unknown (old browsers): keep it
  const a = new Uint8Array(k);
  const b = b64urlToBytes(publicKey);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export interface PushConfig {
  configured: boolean;
  publicKey: string | null;
}

export const getPushConfig = () => api<PushConfig>('GET', '/api/admin/push/config');

/** Sends this browser's subscription to the server (adds or refreshes it). */
async function save(sub: PushSubscription) {
  const json = sub.toJSON();
  return api<{ ok: true; id: number }>('POST', '/api/admin/push/devices', { endpoint: json.endpoint, keys: json.keys, label: deviceLabel() });
}

/**
 * Current subscription of this browser, kept in step with the server: an old
 * subscription made with another server key is replaced, and one the server
 * forgot (e.g. deactivated) is sent again — only if permission is granted.
 */
export async function currentSubscription(cfg: PushConfig): Promise<PushSubscription | null> {
  const reg = await registration();
  if (!reg || !pushSupported()) return null;
  let sub = await reg.pushManager.getSubscription();
  if (!sub || Notification.permission !== 'granted' || !cfg.publicKey) return sub;
  if (!sameKey(sub, cfg.publicKey)) {
    await sub.unsubscribe().catch(() => undefined);
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(cfg.publicKey) });
  }
  await save(sub);
  return sub;
}

export type EnableResult = { ok: true; sub: PushSubscription } | { ok: false; reason: 'denied' | 'dismissed' | 'unsupported' | 'not-configured' | 'error'; message?: string };

/** Asks permission (must be called from a click) and registers this device. */
export async function enablePush(cfg: PushConfig): Promise<EnableResult> {
  if (!pushSupported()) return { ok: false, reason: 'unsupported' };
  if (!cfg.configured || !cfg.publicKey) return { ok: false, reason: 'not-configured' };
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return { ok: false, reason: 'denied' };
  if (permission !== 'granted') return { ok: false, reason: 'dismissed' };
  try {
    const reg = await registration();
    if (!reg) return { ok: false, reason: 'unsupported' };
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, cfg.publicKey)) {
      await sub.unsubscribe().catch(() => undefined);
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(cfg.publicKey) });
    await save(sub);
    return { ok: true, sub };
  } catch (err) {
    return { ok: false, reason: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

/** This device stops receiving notifications (server first, then browser). */
export async function disablePush(sub: PushSubscription): Promise<void> {
  await api('DELETE', '/api/admin/push/devices', { endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => undefined);
}
