/**
 * Worker entry point: the Astro site (fetch) plus the weekly database backup
 * (scheduled, Cron Trigger in wrangler.jsonc → "triggers"). A failed backup
 * is reported in the admin notification centre and pushed to the director.
 * Cron Triggers are included in the Workers Free plan (5 per account).
 */
import astro from '@astrojs/cloudflare/entrypoints/server';
import { storeSnapshot } from './lib/server/backup';
import { backupFailedEvent, notifyAdmin, pushConfigFromEnv } from './lib/server/notifications';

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
          // Tell the director (notification centre + push to their devices).
          const day = new Date(controller.scheduledTime).toISOString().slice(0, 10);
          return notifyAdmin(env.DB, backupFailedEvent(day), pushConfigFromEnv(env as unknown as Record<string, unknown>)).then(() => {
            throw err;
          });
        },
      ),
    );
  },
} satisfies ExportedHandler<Env>;
