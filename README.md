# Compliance Execution Platform — Module ISO 9001

**FR** — Plateforme d'exécution de la conformité : les workflows qualité définis par
le responsable qualité sont exécutés sur le terrain, étape par étape, et chaque
geste produit sa propre preuve. Un assistant IA **décompose** ces étapes sans
jamais en créer.

**EN** — Compliance execution platform: quality workflows defined by the quality
manager are executed in the field, step by step, and every action produces its own
evidence. An AI assistant **breaks steps down** without ever creating new ones.

Toute l'application est bilingue **français / anglais** — libellés d'interface,
définitions de workflows, messages de garde-fous, catalogue d'erreurs et guidage IA.
The whole application is bilingual **French / English** — UI labels, workflow
definitions, guardrail messages, error catalogue and AI guidance.

---

## Principe fondamental / Core principle

> L'IA ne génère **pas** de workflows. Elle décompose, précise et guide l'exécution
> des workflows métier déjà définis par le responsable qualité.
>
> The AI does **not** generate workflows. It decomposes, clarifies and guides the
> execution of business workflows already defined by the quality manager.

Six règles non négociables (§2.3 de la spécification) sont **vérifiées par le
serveur**, jamais confiées au modèle :

| Règle | Nom / Name | Application dans le code |
| --- | --- | --- |
| R1 | Pas de création / No creation | `AiDecompositionEngine.guide` refuse toute étape absente du registre de workflows |
| R2 | Pas de seuil inventé / No invented thresholds | `enforceNoInventedThresholds` remplace tout nombre absent des seuils, du workflow ou du contexte tenant |
| R3 | Source obligatoire / Mandatory source | `enforceSourceCitation` écarte les sources hors périmètre et lève le badge « Source manquante » |
| R4 | Humain dans la boucle / Human in the loop | Les décompositions issues d'un modèle restent `draft` ; l'employé ne voit que `validated` |
| R5 | Traçabilité / Traceability | Chaque appel alimente `ai_interaction_log` (empreintes, latence, langue, violations) |
| R6 | Repli / Fallback | Dépassement du SLA ou panne fournisseur ⇒ guidage statique dérivé du workflow |

---

## Démarrage rapide / Quick start

```bash
npm install
cp .env.example .env

# API (http://localhost:3001) + PWA (http://localhost:5173)
npm run dev
```

Comptes de démonstration (mot de passe `demo`) / demo accounts (password `demo`) :

| E-mail | Rôle / Role | Tenant |
| --- | --- | --- |
| `marie@demo.test` | `operator` | Fromagerie Demo |
| `paul@demo.test` | `process_owner` | Fromagerie Demo |
| `claire@demo.test` | `quality_manager` | Fromagerie Demo |
| `sofia@demo.test` | `site_manager` | Fromagerie Demo |
| `pierre@beta.test` | `operator` | Beta Mécanique |

Le second tenant existe pour rendre l'isolation multi-tenant réellement exerçable.
The second tenant exists so that multi-tenant isolation can actually be exercised.

### Commandes / Commands

```bash
npm run dev          # API + PWA en développement
npm run build        # shared → server → web
npm test             # 37 tests (scénarios §7.4, règles IA, i18n, garde-fous)
npm run typecheck    # TypeScript strict sur les trois paquets
```

---

## Architecture

```
packages/
  shared/   Domaine partagé : i18n, catalogue d'erreurs (Annexe C),
            types d'étapes (Annexe B), mapping clauses → workflows (§3.1),
            schéma de workflow (§3.2), règles de conservation (§6.2),
            contrat du moteur IA (§5).
  server/   API Fastify + moteur d'exécution + moteur de décomposition IA.
  web/      PWA React (Vite, Tailwind, React Query, Zustand, Dexie).
db/
  migrations/  PostgreSQL : schéma, table `evidence` (§6.1), RLS (§7.3).
```

### Le workflow métier est roi / The business workflow is king

Les workflows sont des données, pas du code : ils vivent en YAML dans
`packages/server/src/workflows/definitions/`, sont validés par Zod au démarrage,
et sont destinés à être stockés dans `workflow_definitions.definition` (JSONB) en
production. Six workflows sont livrés :

| Clause | Workflow | Couverture |
| --- | --- | --- |
| 4.1 | `WF_CONTEXT_ANALYSIS` | Contexte interne/externe, amendement climat, approbation |
| 5.1 | `WF_LEADERSHIP_REVIEW` | Gemba walk, culture qualité et éthique, alignement politique |
| 6.1 | `WF_RISK_OPPORTUNITY` | Identification, criticité, traitement, approbation |
| 8.5 | `WF_PRODUCTION_CONTROL` | Matières, température, photo, traçabilité de lot |
| 8.7 | `WF_NC_HANDLING` | Photo, isolement, décision de traitement |
| 10.2 | `WF_CORRECTIVE_ACTION` | Confinement, gravité, cause racine, action, validation |

Ajouter une clause = ajouter un fichier YAML bilingue. Aucun code à écrire.
Adding a clause = adding a bilingual YAML file. No code to write.

### La preuve est automatique / Evidence is automatic

Chaque soumission d'étape produit une ligne `evidence` : empreinte SHA-256,
horodatage, auteur, appareil, catégorie de conservation et date de fin de
rétention calculée depuis la clause (§6.2). Le démarrage, la soumission finale,
l'approbation et le déclenchement d'un garde-fou produisent eux aussi leur preuve
système — c'est la « preuve par le travail » du §6.4.

`GET /api/v1/evidence/:id/trace` répond aux huit questions du §6.3 :
WHO / WHAT / WHEN / WHERE / WHY / WHICH VERSION / WHICH OBJECT / WHICH EVIDENCE.

### Garde-fous / Guardrails

Les conditions (`value > 4`, `value == 'non_pertinent'`) sont **analysées**, jamais
évaluées dynamiquement : une définition de workflow ne peut pas injecter de code.
Les actions disponibles vont de l'avertissement au blocage avec création
automatique de non-conformité et notification du responsable qualité.

---

## Internationalisation / Internationalisation

- **Modèle** — toute chaîne destinée à un humain est un `LocalizedText` (`{ fr, en }`)
  dans `packages/shared`. Les codes machine (`non_pertinent`, `ERR_TENANT_ISOLATION`,
  `WF_CONTEXT_ANALYSIS`) ne sont jamais traduits.
- **Négociation** — `?locale=`, puis `X-Locale`, puis `Accept-Language` (facteurs `q`
  respectés), puis le français par défaut. La réponse porte `Content-Language` et
  `Vary: Accept-Language`.
- **Résolution** — un hook `preSerialization` unique résout tous les `LocalizedText`
  d'une réponse : aucune route ne peut oublier de traduire la sienne.
- **Guidage IA** — les prompts existent dans les deux langues : le guidage est
  *rédigé* en français ou en anglais, pas traduit après coup. Les brouillons R4 sont
  validés langue par langue.
- **Frontend** — `I18nProvider` fournit `t()`, `formatDate()` et `formatNumber()`
  (via `Intl`), la langue est persistée, et elle fait partie des clés de cache
  React Query : changer de langue rafraîchit tous les libellés servis par l'API.

---

## Sécurité / Security

- **Isolation multi-tenant** — toute lecture est filtrée par tenant. Une action
  existante mais appartenant à un autre tenant renvoie **403** et alimente
  `security_alert` : la tentative reste exploitable en supervision plutôt que
  masquée par un 404.
- **RLS PostgreSQL** — `db/migrations/0003_rls_policies.sql` reproduit la même
  sémantique côté base (`app.current_tenant`, `auth.uid()`), y compris l'accès aux
  preuves conditionné à l'accès à l'action.
- **Audit trail immuable** — table `audit_log` en append-only (règles SQL
  `DO INSTEAD NOTHING`), aucune méthode de modification exposée côté service.
- **Séparation des rôles** — l'exécutant ne peut pas approuver sa propre action
  (`ERR_SEGREGATION_OF_DUTIES`) ; l'action reste `submitted`.
- **Suppression logique uniquement** — une preuve passe en `superseded`, jamais
  supprimée physiquement.

---

## Conformité au périmètre normatif / Normative scope

Le système ne reproduit **aucun** texte normatif ISO protégé. Il stocke des
identifiants de clause, des reformulations opérationnelles rédigées par
l'organisation, des workflows métier et des preuves d'exécution.

The system reproduces **no** copyrighted ISO normative text. It stores clause
identifiers, operational restatements written by the organisation, business
workflows and execution evidence.

---

## Tests

`npm test` exécute 37 tests, dont les cinq scénarios obligatoires du §7.4 :

1. Exécution normale avec guidage IA → preuve avec checksum, statut `submitted`, audit log
2. Valeur hors limite → garde-fou `TEMP_CRITICAL`, blocage, NC automatique, notification
3. Accès inter-tenant → 403 + `security_alert`
4. Clôture CAPA sans vérification d'efficacité → `ERR_EFFECTIVENESS_REQUIRED`
5. Approbation par l'exécutant → `ERR_SEGREGATION_OF_DUTIES`, action inchangée

S'y ajoutent les règles IA R1–R6 (avec fournisseurs simulés défaillants), la
négociation de langue, et le moteur de garde-fous et de validation.

---

## Base de données / Database

```bash
psql "$DATABASE_URL" -f db/migrations/0001_core_schema.sql
psql "$DATABASE_URL" -f db/migrations/0002_evidence_and_traceability.sql
psql "$DATABASE_URL" -f db/migrations/0003_rls_policies.sql
```

Chaque migration dispose de son `.down.sql` réversible.
Every migration ships a reversible `.down.sql`.

L'implémentation livrée utilise un dépôt en mémoire appliquant la **même**
sémantique d'isolation que les policies RLS, ce qui permet d'exécuter et de tester
la plateforme sans base externe. Le portage vers PostgreSQL se limite à remplacer
`Store` par un adaptateur SQL : les services ne connaissent que ses méthodes.

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture détaillée, flux d'exécution, moteur IA
- [`docs/API.md`](docs/API.md) — référence des endpoints (§7.2)
- [`docs/I18N.md`](docs/I18N.md) — modèle d'internationalisation et procédure d'ajout d'une langue
