/**
 * GET  /api/admin/projects   all projects (drafts included)
 * POST /api/admin/projects   create a draft project
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { parseProjectInput } from '@/lib/admin/project-input';
import { AdminError, createProject, listAdminProjects } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = () => handle('list projects', async () => json({ projects: await listAdminProjects(getDb()) }));

export const POST: APIRoute = ({ request }) =>
  handle('create project', async () => {
    const parsed = parseProjectInput(await readJson(request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    const created = await createProject(getDb(), parsed.value);
    return json(created, 201);
  });
