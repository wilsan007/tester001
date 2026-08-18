# Référence API / API reference

Base : `/api/v1` — Authentification : `Authorization: Bearer <token>`
Langue / Language : `?locale=fr|en`, `X-Locale`, ou `Accept-Language`.
Chaque réponse porte `Content-Language` et `X-Correlation-Id`.

---

## Authentification & tenant

| Méthode | Chemin | Description |
| --- | --- | --- |
| `POST` | `/auth/login` | `{ email, password }` → `{ token, expiresAt, user }` |
| `POST` | `/auth/refresh` | Renouvelle le jeton de la session courante |
| `GET` | `/tenants/me` | Tenant, utilisateur et site courants |

## Actions terrain / Field actions

| Méthode | Chemin | Description |
| --- | --- | --- |
| `GET` | `/actions/assigned` | Actions assignées (toutes celles du tenant pour un superviseur) |
| `GET` | `/actions/:id` | Action, définition, soumissions, preuves, étapes restantes |
| `POST` | `/actions/:id/start` | Démarre l'action — produit une preuve système |
| `POST` | `/actions/:id/steps/:stepId/submit` | Valide une étape : validation, garde-fous, preuve |
| `POST` | `/actions/:id/steps/:stepId/evidence` | Ajoute une preuve à une étape sans la resoumettre |
| `POST` | `/actions/:id/submit` | Soumet l'action — snapshot complet en preuve |
| `POST` | `/actions/:id/approve` | Approuve ou rejette (séparation des rôles) |
| `POST` | `/actions/:id/exception` | Lève un blocage après résolution documentée (superviseur) |

Réponse de `…/submit` d'étape :

```jsonc
{
  "submission":  { "stepId": "ST_PROD_001_02", "value": "7", "triggeredGuardrails": ["TEMP_CRITICAL"] },
  "evidence":    { "checksum": "…", "retentionCategory": "operational_control_evidence", "retainUntil": "…" },
  "triggeredGuardrails": ["TEMP_CRITICAL"],
  "guardrailMessages":   ["Temperature above the configured maximum (4 °C)…"],
  "blocked": true,
  "createdNonConformityId": "…",
  "action": { "status": "blocked", "blockedReason": "…" }
}
```

## Assistant IA / AI assistant

| Méthode | Chemin | Description |
| --- | --- | --- |
| `POST` | `/ai/guidance` | `{ actionId, stepId }` → `{ guidance, microSteps, sources, confidence, sourceMissing }` |
| `POST` | `/ai/guidance/validate` | Valide un brouillon R4 (superviseur, par langue) |
| `GET` | `/ai/interactions` | Journal `ai_interaction_log` (superviseur) |

Le guidage refuse toute étape absente d'un workflow publié (R1 → 404 avec
`details.rule = "R1"`).

## Preuves / Evidence

| Méthode | Chemin | Description |
| --- | --- | --- |
| `POST` | `/evidence` | Capture une preuve rattachée à une action |
| `GET` | `/evidence/:id` | Preuve + règle de conservation applicable |
| `GET` | `/evidence/:id/trace` | Chaîne WHO/WHAT/WHEN/WHERE/WHY/VERSION/OBJECT/EVIDENCE |
| `DELETE` | `/evidence/:id` | Suppression **logique** uniquement (`superseded`) |
| `POST` | `/files` | Enregistre les métadonnées et l'empreinte d'un fichier téléversé |
| `GET` | `/files/:id` | Métadonnées d'un fichier |

## Non-conformités & CAPA

| Méthode | Chemin | Description |
| --- | --- | --- |
| `GET` | `/nonconformities` | Registre des non-conformités |
| `POST` | `/nonconformities` | Crée une NC (`title` / `description` bilingues ou simples) |
| `POST` | `/nonconformities/:id/capa` | Ouvre une action corrective |
| `GET` | `/capa` | Liste des CAPA |
| `POST` | `/capa/:id/root-cause` | Cause racine, outil, action corrective |
| `POST` | `/capa/:id/implemented` | Marque l'action implémentée + indicateur de suivi |
| `POST` | `/capa/:id/effectiveness-check` | Vérification d'efficacité (`effective` / `not_effective`) |
| `POST` | `/capa/:id/close` | Clôture — refusée sans efficacité démontrée |

## Audit & tableaux de bord

| Méthode | Chemin | Description |
| --- | --- | --- |
| `GET` | `/audit-log` | Journal du tenant (superviseur), filtre `objectId`, `limit` |
| `GET` | `/audit-log/trace/:evidenceId` | Chaîne de traçabilité + entrées d'audit liées |
| `GET` | `/audit-log/integrity-alerts` | Garde-fous déclenchés |
| `GET` | `/dashboard/employee` | Charge de travail personnelle |
| `GET` | `/dashboard/manager` | Répartition par statut et par intervenant |
| `GET` | `/dashboard/quality` | NC, CAPA, alertes d'intégrité |
| `GET` | `/dashboard/audit-readiness` | Couverture par clause : lignes de l'Annexe A, complétées par les clauses couvertes par un workflow publié (`source` distingue les deux) |

## Référentiels / Reference data

| Méthode | Chemin | Description |
| --- | --- | --- |
| `GET` | `/workflows` | Les 28 workflows publiés + couverture des 28 clauses |
| `GET` | `/workflows/:workflowId` | Définition complète |
| `GET` | `/reference/step-types` | Catalogue de l'Annexe B |
| `GET` | `/reference/evidence-matrix` | Matrice de l'Annexe A |

---

## Format d'erreur / Error format

```jsonc
{
  "code": "ERR_SEGREGATION_OF_DUTIES",
  "message": "Vous ne pouvez pas approuver votre propre action",
  "context": "Conflit de rôles",
  "locale": "fr",
  "details": { "actionId": "…" }
}
```

Le `code` est stable et testable ; `message` et `context` suivent la langue
négociée. Catalogue complet : Annexe C, implémenté dans
`packages/shared/src/errors.ts`.

| Code | HTTP |
| --- | --- |
| `ERR_UNAUTHENTICATED` | 401 |
| `ERR_TENANT_ISOLATION`, `ERR_SEGREGATION_OF_DUTIES`, `ERR_FORBIDDEN_ROLE` | 403 |
| `ERR_NOT_FOUND` | 404 |
| `ERR_INVALID_INPUT` | 400 |
| `ERR_GUARDRAIL_VIOLATION`, `ERR_REQUIRED_STEP_MISSING`, `ERR_REQUIRED_EVIDENCE_MISSING`, `ERR_EFFECTIVENESS_REQUIRED`, `ERR_DEADLINE_EXPIRED` | 422 |
| `ERR_SYNC_CONFLICT`, `ERR_VERSION_MISMATCH`, `ERR_INVALID_STATE` | 409 |
