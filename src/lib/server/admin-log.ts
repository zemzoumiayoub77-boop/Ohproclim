/**
 * Administrator action log (table `admin_log`, migration 0004).
 *
 * The middleware records every successful change made through /api/admin
 * (method + path + a readable French label). It is a security trail: if the
 * admin account were ever misused, the director can see what was changed and
 * when. Entries are kept 12 months, then purged automatically.
 */
import type { Db } from '@/lib/server/admin-projects';

export const LOG_RETENTION_DAYS = 365;

const RULES: [method: string, pattern: RegExp, label: string][] = [
  ['POST', /^\/api\/admin\/projects$/, 'Réalisation ajoutée'],
  ['PUT', /^\/api\/admin\/projects\/\d+$/, 'Réalisation modifiée'],
  ['DELETE', /^\/api\/admin\/projects\/\d+$/, 'Réalisation supprimée'],
  ['POST', /^\/api\/admin\/projects\/\d+\/status$/, 'Réalisation publiée ou dépubliée'],
  ['POST', /^\/api\/admin\/projects\/\d+\/images$/, 'Photo ajoutée à une réalisation'],
  ['PATCH', /^\/api\/admin\/projects\/\d+\/images\/\d+$/, 'Photo de réalisation déplacée ou choisie en couverture'],
  ['DELETE', /^\/api\/admin\/projects\/\d+\/images\/\d+$/, 'Photo de réalisation supprimée'],
  ['POST', /^\/api\/admin\/services$/, 'Service ajouté'],
  ['PUT', /^\/api\/admin\/services\/\d+$/, 'Service modifié'],
  ['PATCH', /^\/api\/admin\/services\/\d+$/, 'Service publié, masqué ou déplacé'],
  ['DELETE', /^\/api\/admin\/services\/\d+$/, 'Service supprimé'],
  ['POST', /^\/api\/admin\/faqs$/, 'Question FAQ ajoutée'],
  ['PUT', /^\/api\/admin\/faqs\/\d+$/, 'Question FAQ modifiée'],
  ['PATCH', /^\/api\/admin\/faqs\/\d+$/, 'Question FAQ affichée, masquée ou déplacée'],
  ['DELETE', /^\/api\/admin\/faqs\/\d+$/, 'Question FAQ supprimée'],
  ['PATCH', /^\/api\/admin\/reviews\/\d+$/, 'Avis publié ou masqué'],
  ['DELETE', /^\/api\/admin\/reviews\/\d+$/, 'Avis supprimé'],
  ['PATCH', /^\/api\/admin\/quotes\/\d+$/, 'Suivi d’une demande de devis'],
  ['DELETE', /^\/api\/admin\/quotes\/\d+$/, 'Demande de devis supprimée'],
  ['PUT', /^\/api\/admin\/company$/, 'Informations de l’entreprise modifiées'],
  ['POST', /^\/api\/admin\/invoices$/, 'Facture créée'],
  ['PUT', /^\/api\/admin\/invoices\/settings$/, 'Réglages des factures modifiés'],
  ['PUT', /^\/api\/admin\/invoices\/\d+$/, 'Facture modifiée'],
  ['PATCH', /^\/api\/admin\/invoices\/\d+$/, 'Facture marquée payée, à payer ou annulée'],
  ['DELETE', /^\/api\/admin\/invoices\/\d+$/, 'Facture supprimée'],
  ['PUT', /^\/api\/admin\/invoices\/numbering$/, 'Numéro de la prochaine facture modifié'],
  ['POST', /^\/api\/admin\/invoices\/stamp$/, 'Cachet de l’entreprise enregistré'],
  ['DELETE', /^\/api\/admin\/invoices\/stamp$/, 'Cachet de l’entreprise supprimé'],
  ['POST', /^\/api\/admin\/estimates$/, 'Devis créé'],
  ['PUT', /^\/api\/admin\/estimates\/\d+$/, 'Devis modifié'],
  ['PATCH', /^\/api\/admin\/estimates\/\d+$/, 'Devis marqué accepté, refusé ou en attente'],
  ['DELETE', /^\/api\/admin\/estimates\/\d+$/, 'Devis supprimé'],
  ['POST', /^\/api\/admin\/estimates\/\d+\/sent$/, 'Devis envoyé sur WhatsApp (demande terminée)'],
  ['POST', /^\/api\/admin\/clients$/, 'Client ajouté'],
  ['PUT', /^\/api\/admin\/clients\/\d+$/, 'Client modifié'],
  ['DELETE', /^\/api\/admin\/clients\/\d+$/, 'Client supprimé'],
  ['POST', /^\/api\/admin\/employees$/, 'Employé ajouté'],
  ['PUT', /^\/api\/admin\/employees\/\d+$/, 'Employé modifié'],
  ['DELETE', /^\/api\/admin\/employees\/\d+$/, 'Employé supprimé'],
  ['PUT', /^\/api\/admin\/employees\/days$/, 'Pointage des employés enregistré'],
  ['POST', /^\/api\/admin\/employees\/\d+\/payments$/, 'Avance ou paie enregistrée'],
  ['DELETE', /^\/api\/admin\/employees\/\d+\/payments\/\d+$/, 'Avance ou paie supprimée'],
  ['POST', /^\/api\/admin\/storage\/repair$/, 'Stockage des photos vérifié et réparé'],
  ['POST', /^\/api\/admin\/backups\/download$/, 'Sauvegarde téléchargée'],
  ['POST', /^\/api\/admin\/push\/devices$/, 'Notifications activées sur un appareil'],
  ['DELETE', /^\/api\/admin\/push\/devices$/, 'Notifications désactivées sur un appareil'],
  ['DELETE', /^\/api\/admin\/push\/devices\/\d+$/, 'Appareil retiré des notifications'],
  ['POST', /^\/api\/admin\/push\/test$/, 'Notification de test envoyée'],
  ['PUT', /^\/api\/admin\/notifications\/settings$/, 'Réglages des notifications modifiés'],
  ['POST', /^\/api\/admin\/notifications\/read$/, 'Notifications marquées comme lues'],
  ['DELETE', /^\/api\/admin\/notifications$/, 'Anciennes notifications effacées'],
];

/** Readable label for an admin change, with the item number when there is one. */
export function describeAdminAction(method: string, path: string): string {
  const clean = path.replace(/\/+$/, '');
  const rule = RULES.find(([m, re]) => m === method && re.test(clean));
  const id = /\/(\d+)(?:\/|$)/.exec(clean)?.[1];
  if (!rule) return `${method} ${clean}`.slice(0, 120);
  return id ? `${rule[2]} (n° ${id})` : rule[2];
}

export interface AdminLogEntry {
  id: number;
  createdAt: string;
  email: string;
  label: string;
}

export async function logAdminAction(db: Db, e: { email: string; method: string; path: string; status: number }): Promise<void> {
  await db.batch([
    db
      .prepare('INSERT INTO admin_log (email, method, path, label, status) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(e.email.slice(0, 254), e.method, e.path.slice(0, 200), describeAdminAction(e.method, e.path), e.status),
    db.prepare("DELETE FROM admin_log WHERE created_at < strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?1)").bind(`-${LOG_RETENTION_DAYS} days`),
  ]);
}

export async function listAdminLog(db: Db, limit = 10): Promise<AdminLogEntry[]> {
  const { results } = await db
    .prepare('SELECT id, created_at, email, label FROM admin_log ORDER BY created_at DESC, id DESC LIMIT ?1')
    .bind(limit)
    .all<{ id: number; created_at: string; email: string; label: string }>();
  return results.map((r) => ({ id: r.id, createdAt: r.created_at, email: r.email, label: r.label }));
}
