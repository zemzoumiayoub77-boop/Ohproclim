/**
 * Stand-in for the `cloudflare:workers` runtime module under Vitest (Node).
 * Code under test receives its database explicitly; this only lets modules
 * that also export runtime helpers (getDb/getEnv) be imported.
 */
export const env: Record<string, unknown> = {};
