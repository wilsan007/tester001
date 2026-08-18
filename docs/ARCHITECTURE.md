# Architecture

**FR / EN** — Architecture détaillée du module ISO 9001 de la Compliance
Execution Platform.

---

## 1. Vue d'ensemble

```
┌─────────────────────────────────────────────────────────────────┐
│  PWA React (packages/web)                                        │
│  Exécution guidée · tableaux de bord · file hors ligne IndexedDB │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTPS · Accept-Language · Bearer
┌───────────────────────────────▼─────────────────────────────────┐
│  API Fastify (packages/server)                                   │
│                                                                  │
│  onRequest        → correlation_id + négociation de langue        │
│  preHandler       → résolution de l'utilisateur et du tenant      │
│  routes           → actions · IA · preuves · NC/CAPA · audit      │
│  preSerialization → résolution des LocalizedText                  │
│                                                                  │
│  ┌────────────────┐  ┌──────────────────┐  ┌──────────────────┐ │
│  │ ActionService  │  │ AiDecomposition  │  │ EvidenceService  │ │
│  │ garde-fous     │  │ Engine (R1–R6)   │  │ checksum · trace │ │
│  └────────┬───────┘  └────────┬─────────┘  └────────┬─────────┘ │
│           └───────────────────┴─────────────────────┘           │
│                          Store (isolation tenant)                │
└───────────────────────────────┬─────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────┐
│  PostgreSQL (db/migrations) — RLS, evidence, audit_log append-only│
└─────────────────────────────────────────────────────────────────┘
```

Le paquet `@cep/shared` porte le domaine commun au serveur et à la PWA :
internationalisation, catalogue d'erreurs, types d'étapes, mapping des clauses,
schéma de workflow, règles de conservation et contrat du moteur IA.

---

## 2. Flux d'exécution d'une action

```
1. GET  /actions/assigned              L'employé voit ses actions
2. POST /actions/:id/start             → preuve système « action_started »
3. POST /ai/guidance                   → décomposition de l'étape (R1–R6)
4. POST /actions/:id/steps/:sid/submit → validation → garde-fous → preuve
5. POST /actions/:id/submit            → snapshot complet en preuve
6. POST /actions/:id/approve           → séparation des rôles → preuve
```

À l'étape 4, dans l'ordre :

1. **Isolation** — `loadAction` refuse toute action d'un autre tenant (403 +
   `security_alert`).
2. **Validation** — type d'étape (Annexe B) puis `validation_rule` du workflow.
   Les règles sont déclaratives (`min_length:50`, `range:2..4`, `regex:^LOT-`) et
   interprétées, jamais évaluées dynamiquement.
3. **Garde-fous** — conditions analysées puis comparées à la valeur soumise.
4. **Justification** — un garde-fou `require_justification` bloque tant que le
   texte n'atteint pas la longueur configurée, et renvoie cette longueur au client.
5. **Preuve** — ligne `evidence` avec checksum SHA-256, catégorie et date de fin
   de rétention dérivées de la clause.
6. **Non-conformité** — un garde-fou `block_and_create_nc` crée la NC, la relie à
   l'étape source et notifie le responsable qualité si la sévérité est critique.
7. **Audit** — `action.step_submitted` avec les garde-fous déclenchés.

---

## 3. Moteur de décomposition IA

```
INPUT   action + étape (registre)  ·  contexte tenant  ·  seuils de `controls`
        ↓
        R1 : l'étape existe-t-elle dans un workflow publié ?     sinon 404
        ↓
        RAG tenant-scopé : uniquement les sources déclarées par l'étape
        ↓
        Fournisseur (Anthropic | template déterministe)   timeout = AI_TIMEOUT_MS
        ↓                                          échec/dépassement → R6
        R2 : tout nombre absent des seuils, du workflow ou du contexte
             est remplacé par le texte de substitution
        R3 : toute source hors périmètre est écartée → badge « Source manquante »
        ↓
        R4 : sortie de modèle ⇒ `draft` ; l'employé ne voit que `validated`
        R5 : ai_interaction_log (empreintes, tokens, latence, langue, violations)
        ↓
OUTPUT  GuidedStep
```

### Pourquoi les règles sont vérifiées après coup

Le prompt rappelle les règles au modèle, mais la conformité n'en dépend pas :
`rule-enforcement.ts` réécrit la sortie de façon déterministe. Les tests utilisent
un fournisseur qui invente un seuil et cite une source inexistante — la réponse
servie reste conforme.

### Fournisseurs

`AiProvider` est une interface à une méthode. Deux implémentations sont livrées :

- `TemplateAiProvider` — déterministe, hors ligne, sans clé API. C'est le mode par
  défaut **et** le filet de sécurité R6. Comme il ne restitue que des données déjà
  validées du tenant, sa sortie est directement opposable (`status: validated`).
- `AnthropicAiProvider` — API Messages de Claude, sortie contrainte par un schéma
  structuré. Sa sortie reste `draft` jusqu'à validation humaine (R4).

---

## 4. Modèle de preuve

`evidence` (§6.1) porte le contexte (action, étape, contrôle, exigence, processus),
l'origine (utilisateur, appareil), le contenu (valeur, unité, fichier, métadonnées),
l'intégrité (checksum, horodatages), la validation, le versionnement
(`supersedes_id`) et la conservation.

**Preuve par le travail (§6.4)** — sont générés sans saisie supplémentaire :
démarrage d'action, validation d'étape, déclenchement de garde-fou (+
`integrity_alert`), soumission (snapshot complet), approbation.

**Conservation (§6.2)** — la catégorie est dérivée de la clause : contrôle
opérationnel 24 mois, audit / revue de direction / CAPA / photo de NC 36 mois,
série de mesures 12 mois. `retain_until` est calculée à la capture.

**Traçabilité (§6.3)** — `GET /evidence/:id/trace` répond en une requête :
WHO, WHAT, WHEN (UTC + heure locale du site), WHERE (appareil, site, GPS),
WHY (clause, exigence, contrôle), WHICH VERSION, WHICH OBJECT, WHICH EVIDENCE.

---

## 5. Isolation multi-tenant

Deux barrières indépendantes appliquent la même règle :

| Couche | Mécanisme |
| --- | --- |
| Base | RLS PostgreSQL — `tenant_id = app_current_tenant()`, accès aux preuves conditionné à l'accès à l'action, lecture d'audit réservée aux superviseurs |
| Application | `Store.findScoped` / `Store.scoped` ; `ActionService.loadAction` distingue « inexistant » (404) de « appartient à un autre tenant » (403 + `security_alert`) |

Le tenant courant provient **toujours** du jeton de session, jamais d'un paramètre
de requête.

---

## 6. Choix d'implémentation notables

- **Dépôt en mémoire** — l'implémentation livrée applique la même sémantique
  d'isolation que les policies RLS, ce qui permet d'exécuter et de tester la
  plateforme sans base externe. Les services ne connaissent que les méthodes de
  `Store` : le portage SQL est un remplacement d'adaptateur.
- **Workflows en YAML** — ce sont des données appartenant au responsable qualité,
  validées par Zod au démarrage. Les 28 clauses de la structure HLS sont
  couvertes ; modifier l'une d'elles n'exige aucun code.
- **Démarrage en échec rapide** — un workflow qui référencerait un prompt template
  inexistant basculerait silencieusement l'employé en mode dégradé. Le serveur
  refuse de démarrer : c'est une erreur de configuration, pas une panne
  d'exécution.
- **Préparation à l'audit** — la matrice de l'Annexe A fait référence pour les
  clauses qu'elle couvre ; les autres clauses publiées sont ajoutées avec des
  attentes déduites du workflow (fréquence, rôle propriétaire, preuves exigées).
  Le champ `source` indique la provenance de chaque ligne.
- **Conditions analysées, pas évaluées** — une définition de workflow ne peut pas
  injecter de code exécutable.
- **React Router v7** — la spécification cite la v6 ; la branche v6 porte des
  avis de sécurité non corrigés. La v7 est utilisée avec la même API (`Routes`,
  `Route`, `NavLink`, `useNavigate`).
- **Adaptateur d'authentification** — jetons signés HMAC pour le développement,
  isolés derrière `TokenService` afin que le passage au fournisseur d'identité de
  production se limite à `issue()` / `verify()`.
