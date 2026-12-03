/**
 * Worker entry point: the Astro site (fetch) plus the weekly database backup
 * (scheduled, Cron Trigger in wrangler.jsonc → "triggers").
 * Cron Triggers are included in the Workers Free plan (5 per account).
 */
import astro from '@astrojs/cloudflare/entrypoints/server';
import { storeSnapshot } from './lib/server/backup';

export default {
  fetch: astro.fetch,
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      storeSnapshot(env.DB, env.PRIVATE, new Date(controller.scheduledTime)).then(
        ({ key, deleted }) => console.log(`[backup] stored ${key}${deleted.length ? `, removed ${deleted.length} old` : ''}`),
        (err: unknown) => {
          // Shown in the Cloudflare dashboard (Workers → Logs). The admin dashboard
          // also warns when the latest backup is more than 8 days old.
          console.error('[backup] weekly backup FAILED', err);
          throw err;
        },
      ),
    );
  },
} satisfies ExportedHandler<Env>;
