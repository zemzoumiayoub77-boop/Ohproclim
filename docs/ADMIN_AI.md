# Assistant IA de l’administration

L’administration contient un assistant IA (Cloudflare **Workers AI**) qui
prépare des **brouillons**. Il n’enregistre jamais rien : le directeur relit,
corrige et clique lui-même sur « Enregistrer ».

| Où | Bouton | Ce qu’il fait |
|---|---|---|
| Factures › Nouvelle facture | **Préparer la facture** | Une phrase (français, darija ou arabe) → nom, téléphone, adresse, objet et lignes Fournitures / Main-d’œuvre. Remplit seulement les champs vides ; les lignes déjà tapées sont gardées. |
| Services, FAQ (onglets arabe / anglais) | **Traduire en arabe / anglais (IA)** | Traduit le français dans les champs **vides** de la langue choisie. |
| Réalisations (blocs arabe / anglais) | **Traduire en … (IA)** | Titre, description courte et ville. |
| Textes longs en français (Services, FAQ, description d’une réalisation) | **Améliorer le texte (IA)** | Réécrit le texte proprement, avec **Revenir à mon texte**. |

## Ce que l’assistant ne fait pas (garde-fous dans le code)

- **Aucun prix inventé** : un prix n’est gardé que s’il est écrit dans la
  phrase (ou s’il vient d’un total écrit divisé par la quantité). Sinon la
  ligne reste sans prix et un message demande de la compléter.
- **Aucun téléphone inventé** : le numéro doit apparaître dans la phrase.
- Main-d’œuvre : toujours un montant seul (pas de quantité).
- Les consignes envoyées au modèle interdisent d’ajouter des informations
  (prix, garanties, marques, délais…). Le modèle peut quand même se tromper :
  **toujours relire**.
- Rien n’est enregistré, publié ou envoyé au client par l’assistant.

Code : `src/lib/ai/assistant.ts` (consignes et vérifications),
`src/lib/server/ai.ts` (appel et limite), `src/pages/api/admin/ai.ts`,
`src/components/admin/AiTools.tsx`.

## Coût : gratuit, avec une limite par jour

- Workers AI donne **10 000 « Neurons » gratuits par jour** (remis à zéro à
  00:00 UTC, soit 1 h du matin au Maroc) sur le plan gratuit Workers.
  Au-delà, sur le plan gratuit, les demandes **échouent** : rien n’est
  facturé tant que le plan payant (Workers Paid) n’est pas activé. Ne pas
  l’activer sans décision explicite.
  Source : developers.cloudflare.com/workers-ai/platform/pricing/ (vérifié le
  9 décembre 2026 ; les prix peuvent changer).
- Modèle par défaut : `@cf/google/gemma-4-26b-a4b-it` (environ 9 100 neurons
  par million de mots-jetons en entrée, 27 300 en sortie), soit environ
  **65 neurons au maximum par demande** (2 000 jetons de réponse au plus).
- Le site se limite lui-même à **120 demandes par jour**
  (`AI_DAILY_LIMIT`, compteur dans D1) : moins de 8 000 neurons au maximum,
  sous la limite gratuite. Au-delà, un message clair : « disponible demain ».
- Ce n’est **pas illimité**. Pour un usage normal (quelques factures et
  traductions par jour) la limite n’est pas atteinte.

## Réglages

- `wrangler.jsonc` : liaison `"ai": { "binding": "AI" }` (obligatoire,
  vérifiée par `npm run check:prod`) et variable `AI_MODEL`.
- Changer de modèle : modifier `AI_MODEL` (un modèle de
  developers.cloudflare.com/workers-ai/models/ **disponible sur le plan
  gratuit**), puis redéployer. Certains modèles sont réservés au plan payant
  (ex. kimi, glm, deepseek-v4) : ne pas les choisir.
- Aucune clé API : la liaison Workers AI utilise le compte Cloudflare du site.

## Limites honnêtes

- Le modèle comprend bien le français, moins bien la darija ; en cas de
  doute, écrire la phrase en français simple.
- La traduction arabe est en arabe standard : à relire par une personne
  arabophone avant publication.
- Les tests automatiques (`npm run test:e2e -- ai`) utilisent des **réponses
  simulées** (`AI_FAKE=1`, interdit en production par `check:prod`) : ils
  vérifient les formulaires et les garde-fous, **pas la qualité du vrai
  modèle**. Celle-ci se teste sur le site en ligne après déploiement.

## En cas de « réponse non utilisable »

Le serveur écrit dans Cloudflare › Workers › ohproclim › **Logs** une ligne
`[ai] empty answer` (forme de la réponse, sans texte) ou
`[ai] unusable invoice answer` (début de la réponse). Elle permet de voir si
le modèle a répondu dans un format inattendu.
