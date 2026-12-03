/**
 * Typed access to Cloudflare bindings (server-side only).
 *
 * With @astrojs/cloudflare v13+ the bindings are read from the
 * `cloudflare:workers` module. Types come from `worker-configuration.d.ts`
 * (regenerate with `npm run cf-typegen` after editing wrangler.jsonc).
 */
import { env } from 'cloudflare:workers';

export type AppEnv = Cloudflare.Env;

export function getEnv(): AppEnv {
  return env as AppEnv;
}

export function getDb(): D1Database {
  return getEnv().DB;
}
