// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://docs.astro.build/en/reference/configuration-reference/
export default defineConfig({
  // Canonical host (decision D6): www.ohproclim.com, the apex redirects to it.
  site: 'https://www.ohproclim.com',
  trailingSlash: 'ignore',

  // Hybrid rendering: everything is prerendered (static, free & unlimited on
  // Cloudflare Static Assets) unless a page/endpoint opts out with
  // `export const prerender = false` (D1-backed pages and APIs).
  output: 'static',

  adapter: cloudflare({
    // Static images are optimised at build time with Sharp; images uploaded
    // by the admin are already compressed in the browser before reaching R2.
    imageService: 'compile',
  }),

  // No server-side sessions: avoids an auto-provisioned KV namespace we don't
  // need. Admin identity comes from the Cloudflare Access JWT on each request.
  session: false,

  i18n: {
    locales: ['fr', 'ar', 'en'],
    defaultLocale: 'fr',
    // Manual: every public page already lives under /fr, /ar or /en and "/"
    // redirects by browser language (src/pages/index.ts). The built-in
    // routing would answer 404 for pages outside a locale, such as /admin.
    routing: 'manual',
  },

  integrations: [react()],

  vite: {
    plugins: [tailwindcss()],
  },
});
