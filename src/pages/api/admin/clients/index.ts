/**
 * GET  /api/admin/clients   list of clients
 * POST /api/admin/clients   add a client by hand
 */
import type { APIRoute } from 'astro';
import { parseClientInput } from '@/lib/invoices/client';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { createClient, listClients } from '@/lib/server/clients';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = () => handle('list clients', async () => json({ clients: await listClients(getDb()) }));

export const POST: APIRoute = ({ request }) =>
  handle('create client', async () => {
    const parsed = parseClientInput(await readJson(request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ client: await createClient(getDb(), parsed.value) }, 201);
  });
