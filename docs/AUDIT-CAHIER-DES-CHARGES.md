# Audit de conformité au cahier des charges

**Document audité** : « Plateforme SaaS de Management ISO & Compliance Execution »,
version 1.0 — 165 sections + 4 annexes.
**Code audité** : branche `claude/creer-ceci-29aur1`, 11 978 lignes TypeScript,
28 workflows métier, 52 tests.
**Méthode** : inventaire du code réel (tables, endpoints, services, pages, tests),
puis confrontation section par section. Aucune affirmation de ce document n'est
tirée de l'intention : chacune est vérifiable dans le dépôt.

---

## 1. Réponse en une phrase

> **L'idée générale est réalisée ; le périmètre de la plateforme ne l'est pas.**

La chaîne verticale qui fait la thèse du produit — transformer une exigence en
travail guidé, produire la preuve automatiquement, détecter l'écart, le conduire
jusqu'à l'efficacité vérifiée — **fonctionne de bout en bout et est testée**.

Ce qui manque, ce sont les **registres transverses** (risques, documents,
compétences, formations, fournisseurs, changements, audits) et les **services de
plateforme** (notifications, échéances, recherche, exports, intégrations).

Estimation de couverture : **environ 40 % du cahier des charges**, concentrés sur
les 40 % qui portent la valeur différenciante.

---

## 2. Le test final du §163

Le cahier des charges définit lui-même son critère de réussite : une chaîne de
26 étapes qui doit fonctionner « sans rupture ». Voici où elle passe et où elle
casse.

| Étape §163 | État | Détail |
| --- | --- | --- |
| Créer entreprise | ⚠️ | Tenant existe en base, mais aucun onboarding (§54) : création par seed uniquement |
| Choisir un référentiel | ❌ | Pas de table `standard` ni de sélection de référentiel (§6.1) |
| Définir le scope | ⚠️ | Workflow `WF_SCOPE_DEFINITION` exécutable, mais pas d'entité `scope` |
| Créer sites | ✅ | Table `sites`, isolation par tenant |
| Créer utilisateurs | ✅ | `user_profiles`, 7 rôles |
| Importer documents | ❌ | Absent (§55) |
| Analyser documents | ❌ | Absent (§43) |
| Proposer processus | ❌ | Absent (§44, §97) |
| Créer risques | ⚠️ | Workflow `WF_RISK_OPPORTUNITY` exécutable ; **pas de registre des risques** |
| Créer contrôles | ⚠️ | Table `controls` avec seuils ; pas de CRUD ni d'UI |
| Assigner actions | ⚠️ | Assignation par seed ; pas de planificateur ni de génération depuis un contrôle |
| **Employé exécute** | ✅ | Cœur du produit |
| **Guidage** | ✅ | Moteur de décomposition, règles R1–R6 vérifiées serveur |
| **Preuve** | ✅ | SHA-256, rétention, chaîne de traçabilité complète |
| **Anomalie** | ✅ | Garde-fou → blocage → NC automatique |
| **CAPA** | ✅ | Ouverture depuis la NC |
| **Cause racine** | ✅ | Outil et validation humaine |
| **Action corrective** | ✅ | Responsable, échéance |
| **Preuve** | ✅ | |
| **Effectiveness check** | ✅ | Clôture refusée sans efficacité démontrée |
| Change | ❌ | Pas d'entité `change_request` ni d'analyse d'impact (§24, §25) |
| Training | ❌ | Pas d'entité formation ni de lien document → formation (§27, §29) |
| Audit | ⚠️ | Workflow `WF_INTERNAL_AUDIT` exécutable ; **pas d'entité audit** (scope, équipe, findings) |
| Audit finding | ⚠️ | Constat saisi en texte ; pas d'objet `finding` navigable |
| Audit readiness | ✅ | 28 clauses, chiffres explicables (§159) |
| Management dashboard | ⚠️ | Dashboards employé/manager/qualité ; pas de vue direction (§72) |

**Verdict** : le segment central (**Employé exécute → Effectiveness check**,
9 étapes consécutives) fonctionne sans rupture. Les deux extrémités — la
construction du système en amont, la boucle documentaire et d'audit en aval —
sont incomplètes.

---

## 3. Les 20 principes non négociables (Annexe C)

C'est le meilleur test d'ensemble, parce qu'il porte sur des propriétés et non
sur des fonctionnalités.

| # | Principe | État | Preuve dans le code |
| --- | --- | --- | --- |
| 1 | Tenant isolation | ✅ | RLS `0003_rls_policies.sql` + `Store.findScoped` ; accès inter-tenant → 403 + `security_alert`, testé |
| 2 | Approbation humaine des décisions critiques | ✅ | Étape `approval`, règle R4 (brouillon IA), clôture CAPA |
| 3 | Audit trail immuable | ✅ | Règles SQL `DO INSTEAD NOTHING`, aucune méthode de modification exposée |
| 4 | Objets contrôlés versionnés | ⚠️ | `workflow_definitions` et `evidence` versionnés, chaîne de supersession vérifiée ; **documents, procédures, exigences non versionnés** (entités absentes) |
| 5 | Provenance de la preuve | ✅ | Checksum, auteur, appareil, horodatage UTC + local, source |
| 6 | Pas d'écrasement silencieux | ✅ | Chaîne `supersedes_id` restreinte à la même action, suppression logique motivée et attribuée |
| 7 | Pas d'exigence réglementaire inventée | ✅ | Règle R2 appliquée après génération, testée contre un fournisseur malveillant |
| 8 | Pas de fausse complétion forcée | ✅ | Étapes obligatoires contrôlées, blocage sur garde-fou |
| 9 | Gestion des exceptions | ⚠️ | `/actions/:id/exception` existe mais c'est un **déblocage par le superviseur** ; le « Je ne peux pas effectuer cette action » de l'employé avec taxonomie de motifs (§16, §37) **n'existe pas** |
| 10 | Moindre privilège | ⚠️ | RBAC à 7 rôles ; pas d'ABAC (§5.6), pas de matrice de permissions documentée (§107) |
| 11 | Friction employé minimale | ✅ | Guidage par étape, pré-remplissage sourcé, preuve automatique |
| 12 | Pas de surveillance inutile | ✅ | Les alertes portent sur le processus, jamais sur une personne |
| 13 | Saisie unique | ⚠️ | Pré-remplissage depuis les sources ; **pas de reprise inter-objets** (n° de lot ressaisi entre contrôle et NC) |
| 14 | Un contrôle → plusieurs exigences | ⚠️ | Table `control_requirements` présente et seedée ; **jamais exploitée** dans le calcul de couverture |
| 15 | Un score n'est pas une certification | ❌ | **L'avertissement du §124 n'est affiché nulle part dans l'UI** |
| 16 | Les recommandations IA ne font pas autorité | ✅ | R1–R6, brouillon jusqu'à validation, sources citées |
| 17 | Tout chiffre critique explicable | ✅ | Chaque ligne d'audit readiness porte ses compteurs |
| 18 | Toute action critique traçable | ✅ | WHO/WHAT/WHEN/WHERE/WHY/VERSION/OBJECT/EVIDENCE (§158) |
| 19 | Complétion ≠ efficacité (CAPA) | ✅ | `ERR_EFFECTIVENESS_REQUIRED`, testé dans les deux sens |
| 20 | Analyse d'impact de tout changement | ❌ | **Aucun graphe de dépendances** (§25) |

**Score : 11 respectés, 7 partiels, 2 non respectés.**

Les deux manquements (#15 et #20) sont de nature différente : le #15 se corrige
en une heure, le #20 demande le moteur de graphe de dépendances.

---

## 4. Les 8 scénarios métier obligatoires (§68)

| Scénario | État | Test |
| --- | --- | --- |
| 1. Exécution normale → preuve, clôture, audit log | ✅ | `acceptance.test.ts` |
| 2. Étape obligatoire oubliée → soumission impossible | ⚠️ | Règle implémentée et testée **unitairement** ; pas de test bout-en-bout via l'API |
| 3. Valeur hors limite → blocage + anomalie | ✅ | `acceptance.test.ts` |
| 4. Anomalie critique → escalade ou CAPA | ⚠️ | Notification du responsable qualité journalisée ; **pas de moteur d'escalade** (§62) |
| 5. CAPA terminée → efficacité toujours obligatoire | ✅ | `acceptance.test.ts` |
| 6. Document modifié → version, impact, formation | ❌ | Aucune entité document |
| 7. Approbation de sa propre action → refus | ✅ | `acceptance.test.ts` |
| 8. Accès inter-tenant → refus | ✅ | `acceptance.test.ts` + `security_alert` |

**5 sur 8 pleinement couverts.**

---

## 5. Verdict par phase MVP (§125)

| Phase | Contenu | Couverture |
| --- | --- | --- |
| MVP-1 | Auth, tenant, users, rôles, sites, départements | **~85 %** — tout existe ; `departments` créée mais inexploitée ; auth = adaptateur de développement |
| MVP-2 | Standards, requirements, applicability, processes, risks | **~35 %** — `requirements` et `processes` existent ; **standards, applicability et registre des risques absents** |
| MVP-3 | Controls, actions, guided execution, evidence, guardrails | **~95 %** — cœur complet ; manque le CRUD des contrôles et la génération d'actions depuis un contrôle |
| MVP-4 | Nonconformity, CAPA, audit trail | **~95 %** — complet ; sources de NC limitées à l'action et à la saisie manuelle |
| MVP-5 | Documents, training, competencies | **~20 %** — workflows exécutables, **aucun registre** |
| MVP-6 | Audit, audit readiness, dashboards | **~60 %** — readiness et 4 dashboards ; **pas d'entité audit**, pas de vue direction |
| MVP-7 | AI assistant, document analysis, process builder | **~30 %** — moteur de décomposition complet et gouverné ; **les 5 assistants (§45), l'analyse documentaire (§43) et le process builder (§44) sont absents** |
| MVP-8 | Offline, mobile PWA, integrations | **~45 %** — PWA et file hors ligne avec rejeu ; **pas de work packages, pas de résolution de conflit, pas de chiffrement local, pas d'idempotence, pas d'intégrations** |

---

## 6. Moteurs du cahier des charges : présents / absents

**Présents et opérationnels**

- Work Guidance Engine (§13, §35, §36) — le différenciateur, complet
- Step Engine (§14) — 16 types d'étapes, catalogue Annexe B
- Guardrail Engine (§15) — conditions analysées, jamais évaluées dynamiquement
- Evidence Engine (§17) — checksum, versionnement, rétention, provenance
- Non-conformity Engine (§20) — création manuelle et automatique
- CAPA Engine (§21, §22, §23) — cycle complet avec efficacité obligatoire
- Audit Trail global (§31, §158) — traçabilité en huit dimensions
- Audit Readiness (§34) — 28 clauses, chiffres explicables
- Rule Engine (§58) — partiel : règles en données (YAML), pas d'éditeur
- Approval Engine (§59) — décision, horodatage, commentaire, version d'action
- Segregation of Duties (§60) — configurable par tenant et par étape

**Absents**

| Moteur | Section | Conséquence |
| --- | --- | --- |
| Standard Engine | §6 | Un seul référentiel implicite ; multi-standard (§51) et crosswalk (§52) impossibles |
| Applicability Engine | §7 | Toutes les exigences sont réputées applicables ; pas de justification de non-applicabilité |
| Risk Engine | §9 | Les risques s'exécutent mais ne se capitalisent pas |
| Compliance Graph navigable | §8 | Les liens existent en base mais aucune navigation exigence ↔ contrôle ↔ preuve |
| Exception Engine employé | §16, §37 | L'employé ne peut pas déclarer « je ne peux pas » avec un motif |
| Evidence Confidence Engine | §18 | Pas de priorisation de revue |
| Anti-Gaming Engine | §19 | `integrity_alert` n'est alimentée que par les garde-fous |
| Change Management + Impact | §24, §25 | Principe non négociable #20 non tenu |
| Document Management | §26 | Cycle Draft → Review → Published → Obsolete absent |
| Competency + Training | §28, §29 | Pas d'habilitation, donc pas de blocage d'action pour incompétence |
| Audit Engine | §30 | Pas de plan, d'équipe, de findings objets |
| Notification Engine | §38 | Aucun canal ; seuls des événements d'audit |
| Deadline / Escalation | §61, §62 | `dueAt` sert à trier et à compter les retards ; **aucun rappel, aucune escalade, aucun calendrier ouvré** |
| Search Engine | §47 | Aucune recherche |
| Proof Pack / Exports / Rapports | §48, §49, §119 | Aucun export |
| Maturity Engine | §53, §99 | Absent |
| Onboarding + Import + Migration | §54, §55, §56 | Le système ne peut pas être construit par un client |
| Event Bus + Automations + Jobs | §86, §87 | Aucune queue |
| Integrations | §42 | Aucune couche |
| Feature flags, Billing | §122, §123 | Absents |

---

## 7. Écarts entre la stack demandée et la stack livrée

| Demandé | Livré | Commentaire |
| --- | --- | --- |
| React, TypeScript, Vite, React Router, Tailwind, PWA, IndexedDB | ✅ | React Router **v7** au lieu de v6 : la v6 porte des avis de sécurité non corrigés |
| Node.js, TypeScript, REST, modulaire, Zod | ✅ | Fastify ; validation Zod sur toutes les entrées |
| PostgreSQL, RLS, UUID | ⚠️ | Migrations et policies **écrites et réversibles** mais **non exécutées** : l'application tourne sur un dépôt en mémoire appliquant la même sémantique |
| Stockage S3/Supabase, privé, URLs signées | ❌ | Seules les **métadonnées** de fichier sont gérées ; aucun stockage réel, aucun téléchargement |
| Queue de jobs | ❌ | Absente |
| Abstraction `AIProvider` | ⚠️ | Interface présente avec 2 implémentations, mais signature **`generate()`** et non `generateText/classify/extract` (§3) |
| i18n `fr`, `en`, `ar` | ⚠️ | **fr + en complets** ; arabe et RTL absents |

---

## 8. Limitations connues du code livré

Une revue de logique métier menée après cet audit a corrigé 20 défauts —
autorisations, machines à états, suppression, traçabilité, intégrité. Le détail
figure dans [`REVUE-LOGIQUE-METIER.md`](REVUE-LOGIQUE-METIER.md). Les points
ci-dessous sont ceux qui **restent** ouverts :

1. **Persistance en mémoire.** Le serveur redémarre vide. Les migrations SQL sont
   écrites mais aucun adaptateur PostgreSQL n'est branché.
2. **Authentification de développement.** Jetons HMAC signés localement, mot de
   passe partagé. Isolé derrière `TokenService`, mais ce n'est pas de la
   production.
3. **Génération des références.** `NC-2026-001` est calculée en comptant les
   lignes existantes : correct en mono-processus, à remplacer par une séquence
   côté base lors du portage PostgreSQL.
4. **Aucun test de sécurité au-delà de l'isolation tenant.** IDOR et cloisonnement
   des preuves couverts ; injection, XSS, CSRF, rate limiting (§67) non testés.
5. **`departments` et `devices` créées mais inexploitées.**

Corrigés depuis : rattachement d'une preuve à son contrôle (déclaré et non plus
deviné), suppression logique avec auteur et motif sur les quatre objets
critiques, journal d'audit portant version, instantanés et motif.

---

## 9. Ce que je recommande, par ordre de valeur

**Rang 1 — tenir les principes non négociables encore ouverts (effort faible)**

1. Afficher l'avertissement du §124 dans l'UI (principe #15) — une heure.
2. Ajouter le test bout-en-bout du scénario 2 (§68) — une heure.
3. Corriger `controlIdForStep` en déclarant le contrôle dans la définition de
   l'étape plutôt qu'en le devinant — une demi-journée.
4. Exception Engine employé (§16, §37) avec taxonomie de motifs — un à deux jours.
   C'est le principe #8/#9 et il change réellement le vécu terrain.

**Rang 2 — rendre le système constructible par un client (effort moyen)**

5. Adaptateur PostgreSQL + exécution des migrations existantes.
6. Standard Engine + Applicability Engine : sans eux, le produit ne sait pas
   *quoi* exiger, il ne sait qu'exécuter ce qu'on lui a écrit.
7. CRUD contrôles + génération d'actions depuis un contrôle et sa fréquence.
   Aujourd'hui les actions n'existent que parce que le seed les crée.

**Rang 3 — fermer la boucle qualité (effort élevé)**

8. Document Engine avec versions et cycle d'approbation, puis lien
   document → formation (§27).
9. Change Engine + analyse d'impact (principe #20).
10. Audit Engine avec findings objets.
11. Notification + Deadline + Escalation : le retard est *affiché* mais jamais
    *relancé* — aucune action en retard ne déclenche quoi que ce soit.

**Rang 4 — plateforme**

12. Recherche, exports / proof pack, intégrations, event bus, maturité.

---

## 10. Conclusion

Le cahier des charges dit, au §142, que si l'agent doit choisir entre une
fonctionnalité supplémentaire et trente secondes gagnées sur une action terrain,
il doit choisir la seconde. Le code livré a fait ce choix : il est étroit et
profond plutôt que large et creux.

Le résultat tient la promesse du §164 pour **le segment qu'il couvre** — les
exigences deviennent du travail guidé, le travail produit sa preuve, l'écart est
détecté et conduit jusqu'à l'efficacité vérifiée — et il tient 11 des
20 principes non négociables pleinement, 7 partiellement.

Il ne tient pas encore la promesse du §162 dans son ensemble, parce qu'à la
question **« Que devons-nous respecter ? »** le système répond aujourd'hui
« ce que le responsable qualité a écrit dans un fichier YAML », et non
« les exigences applicables du référentiel que vous avez choisi ».

C'est l'écart principal, et c'est le Rang 2 ci-dessus.
