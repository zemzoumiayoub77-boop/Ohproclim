/**
 * The admin service worker (public/pwa/admin-sw.js), run in a stand-in
 * service worker global: what it caches, what it answers, what a push
 * shows and where a click goes.
 */
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';

const SOURCE = readFileSync(new URL('../public/pwa/admin-sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://www.ohproclim.com';

type Listener = (e: Record<string, unknown>) => void;
interface Env {
  listeners: Record<string, Listener>;
  shown: { title: string; options: Record<string, unknown> }[];
  opened: string[];
  navigated: string[];
  cache: Map<string, Response>;
  fetches: string[];
  network: 'up' | 'down';
  clients: { url: string; focus: () => Promise<void>; navigate: (u: string) => Promise<void>; postMessage: (m: unknown) => void }[];
  messages: unknown[];
}
let env: Env;

function load() {
  env = { listeners: {}, shown: [], opened: [], navigated: [], cache: new Map(), fetches: [], network: 'up', clients: [], messages: [] };
  const e = env;
  const caches = {
    open: async () => ({
      addAll: async (urls: string[]) => urls.forEach((u) => e.cache.set(u, new Response(`cached ${u}`, { headers: { 'content-type': 'text/html' } }))),
    }),
    keys: async () => ['ohp-admin-shell-old', 'other-app-cache'],
    delete: async () => true,
    match: async (u: string) => e.cache.get(u)?.clone(),
  };
  const self = {
    location: new URL(`${ORIGIN}/pwa/admin-sw.js`),
    addEventListener: (t: string, fn: Listener) => (e.listeners[t] = fn),
    skipWaiting: async () => undefined,
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => void e.shown.push({ title, options }),
      pushManager: { subscribe: async () => ({ toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: {} }) }) },
    },
    clients: {
      claim: async () => undefined,
      matchAll: async () => e.clients,
      openWindow: async (u: string) => void e.opened.push(u),
    },
  };
  const fetch = async (req: Request | string) => {
    e.fetches.push(typeof req === 'string' ? req : req.url);
    if (e.network === 'down') throw new TypeError('Failed to fetch');
    return new Response('live admin page', { status: 200 });
  };
  runInNewContext(SOURCE, { self, caches, fetch, URL, Response, Request, Promise, JSON, console });
}

/** Fires an event; returns what was passed to respondWith / waitUntil. */
async function fire(type: string, extra: Record<string, unknown>) {
  let responded: Promise<Response> | undefined;
  const waits: Promise<unknown>[] = [];
  env.listeners[type]!({ ...extra, respondWith: (p: Promise<Response>) => (responded = Promise.resolve(p)), waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);
  return responded ? await responded : undefined;
}
const nav = (path: string, method = 'GET') => ({ request: { url: ORIGIN + path, mode: 'navigate', method } });
const push = (data: unknown) => ({ data: { json: () => (typeof data === 'string' ? JSON.parse(data) : data) } });
const notification = (url: unknown) => ({ notification: { close: () => undefined, data: { url } } });

beforeEach(() => load());

describe('admin service worker: caching', () => {
  it('pre-caches only the offline page and the icons', async () => {
    await fire('install', {});
    expect([...env.cache.keys()].sort()).toEqual(['/pwa/badge-96.png', '/pwa/icon-192.png', '/pwa/offline']);
    expect(SOURCE).not.toMatch(/cache\.put|\.put\(/);
  });

  it('answers admin pages from the network, and the offline page only when there is no network', async () => {
    await fire('install', {});
    expect(await (await fire('fetch', nav('/admin/quotes')))!.text()).toBe('live admin page');
    env.network = 'down';
    const off = (await fire('fetch', nav('/admin/quotes')))!;
    expect(off.status).toBe(200);
    expect(off.redirected).toBe(false);
    expect(await off.text()).toBe('cached /pwa/offline');
  });

  it('does not touch API calls, other methods, the public site or other sites', async () => {
    for (const ev of [
      { request: { url: `${ORIGIN}/api/admin/quotes`, mode: 'cors', method: 'GET' } },
      nav('/admin/quotes', 'POST'),
      nav('/fr/'),
      nav('/administrateur'),
      { request: { url: 'https://evil.example/admin', mode: 'navigate', method: 'GET' } },
    ])
      expect(await fire('fetch', ev)).toBeUndefined();
    expect(env.fetches).toEqual([]);
  });
});

describe('admin service worker: notifications', () => {
  it('shows the push with icon, badge, tag and the admin page to open', async () => {
    env.clients = [{ url: `${ORIGIN}/admin`, focus: async () => undefined, navigate: async () => undefined, postMessage: (m) => env.messages.push(m) }];
    await fire('push', push({ title: 'Nouvelle demande de devis', body: 'Vous avez reçu une nouvelle demande de devis sur le site O&H PRO CLIM.', url: '/admin/quotes#devis-7', tag: 'quote-7' }));
    expect(env.shown).toEqual([
      {
        title: 'Nouvelle demande de devis',
        options: expect.objectContaining({ body: 'Vous avez reçu une nouvelle demande de devis sur le site O&H PRO CLIM.', tag: 'quote-7', icon: '/pwa/icon-192.png', badge: '/pwa/badge-96.png', data: { url: '/admin/quotes#devis-7' }, lang: 'fr' }),
      },
    ]);
    expect(env.messages).toEqual([{ type: 'ohp-notification' }]); // open admin pages refresh their counter
  });

  it('never opens a page outside the admin, even if the payload says so', async () => {
    for (const url of ['https://evil.example/phish', '//evil.example/admin', '/fr/', 'javascript:alert(1)', 42, null]) {
      env.shown = [];
      await fire('push', push({ title: 'x', body: 'y', url }));
      expect((env.shown[0]!.options['data'] as { url: string }).url).toBe('/admin');
    }
  });

  it('shows a generic notification when the payload is unreadable', async () => {
    await fire('push', { data: { json: () => JSON.parse('{oops') } });
    expect(env.shown[0]).toMatchObject({ title: 'O&H PRO CLIM', options: { data: { url: '/admin' } } });
  });

  it('click: focuses an open admin window and goes to the page, or opens a new one', async () => {
    await fire('notificationclick', notification('/admin/reviews#avis-3'));
    expect(env.opened).toEqual(['/admin/reviews#avis-3']);

    let focused = false;
    env.clients = [
      { url: `${ORIGIN}/fr/`, focus: async () => undefined, navigate: async () => undefined, postMessage: () => undefined },
      { url: `${ORIGIN}/admin/projects`, focus: async () => void (focused = true), navigate: async (u) => void env.navigated.push(u), postMessage: () => undefined },
    ];
    await fire('notificationclick', notification('/admin/quotes#devis-9'));
    expect(focused).toBe(true);
    expect(env.navigated).toEqual(['/admin/quotes#devis-9']);

    env.clients = [];
    env.opened = [];
    await fire('notificationclick', notification('https://evil.example'));
    expect(env.opened).toEqual(['/admin']);
  });
});
