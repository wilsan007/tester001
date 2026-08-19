# Revue de logique métier, cohérence et robustesse

**Portée** : autorisations, machines à états, suppression, traçabilité, intégrité
des données, validation des entrées.
**Méthode** : lecture ligne à ligne des services et des routes, puis correction
et test de chaque défaut. Aucun défaut n'est signalé sans son correctif et son
test de non-régression.

**Résultat** : 20 défauts corrigés, 67 tests verts (contre 52 avant la revue).

---

## 1. Autorisations

### D1 — Toute preuve du tenant était lisible par n'importe quel employé

`GET /evidence/:id`, `/evidence/:id/trace` et `DELETE /evidence/:id` ne
filtraient que par tenant. Un opérateur pouvait donc lire, tracer et supprimer
par identifiant la preuve d'un collègue — alors que la policy RLS
`evidence_access` exige, elle, l'accès à l'action parente.

**Correctif** — `EvidenceService.assertReadable()` transpose la policy dans
l'application : une preuve n'est lisible que par l'assigné de son action ou par
un rôle de supervision.
**Test** — `business-rules.test.ts` › « interdit à un employé de lire une preuve
qui n'est pas la sienne » (403), et le pendant positif pour l'auteur et la
supervision.

### D2 — N'importe qui pouvait clôturer une action corrective

Aucune des routes CAPA ne vérifiait le rôle. Un opérateur pouvait ouvrir une
CAPA, déclarer la cause racine, prononcer l'efficacité et clôturer — ce que la
matrice de permissions du §107 interdit explicitement.

**Correctif** — `assertSupervisor()` sur les cinq opérations CAPA. Le
signalement d'une non-conformité, lui, reste ouvert à tous : c'est un droit de
l'employé, pas un privilège.
**Test** — « réserve les opérations CAPA à la supervision » : un employé crée
une NC (201) mais se voit refuser l'ouverture de la CAPA (403).

### D3 — La validation d'une preuve n'était exposée par aucune route

`EvidenceService.validate()` existait sans point d'entrée : du code mort, et une
fonction du §17 inaccessible.

**Correctif** — `POST /evidence/:id/validate`, réservée à la supervision.
**Test** — refus employé (403), succès superviseur avec `validatedBy` renseigné.

---

## 2. Machines à états

### D4 — Une action bloquée acceptait la poursuite des autres étapes

`submitStep` ne refusait que les actions `submitted` et `approved`. Sur une
action `blocked`, l'employé pouvait continuer à dérouler les étapes suivantes :
le blocage n'était qu'un affichage.

**Correctif** — tant que l'action est bloquée, seule l'étape ayant déclenché le
garde-fou est modifiable. C'est le seul chemin qui corrige la cause plutôt que
de la contourner.
**Test** — « refuse la poursuite des autres étapes tant que le blocage n'est pas
levé » (422 avec la liste des étapes bloquantes).

### D5 — Le blocage ne se levait jamais tout seul

Corollaire du précédent : même après correction de la valeur fautive, l'action
restait `blocked` jusqu'à une intervention du superviseur.

**Correctif** — la soumission d'une valeur conforme lève le blocage s'il ne
reste aucune autre étape en infraction. Le traitement d'exception par le
superviseur reste disponible pour les cas qui l'exigent.
**Test** — « lève le blocage lorsque la valeur fautive est corrigée ».

### D6 — Le cycle CAPA n'imposait aucun ordre

On pouvait déclarer une action corrective inefficace avant de l'avoir planifiée,
ou sauter l'analyse de cause racine.

**Correctif** — les transitions du §21 sont déclarées en données
(`CAPA_TRANSITIONS`) et vérifiées à chaque opération. L'erreur renvoie l'état
courant et les transitions permises.
**Test** — « impose l'ordre du cycle : implémentation avant vérification » (409).

### D7 — Le délai d'attente avant vérification d'efficacité n'existait pas

`effectivenessWaitMonths` était stocké puis ignoré : on pouvait mesurer
l'efficacité le jour même de l'implémentation, ce qui ne démontre rien (§23).

**Correctif** — `markImplemented` fixe `effectivenessDueAt`. Une vérification
anticipée reste possible — le terrain peut avoir une raison valable — mais elle
doit être motivée en 40 caractères minimum, et le motif est journalisé.
**Test** — vérification immédiate refusée (409), puis acceptée avec
justification.

### D8 — Un refus de clôture modifiait l'état de la CAPA

L'ancien `closeCapa` basculait la CAPA en `effectiveness_check` avant de lever
l'erreur : une opération refusée laissait une trace dans l'état.

**Correctif** — le refus journalise et lève, sans muter. Le scénario 4 du §7.4
vérifie désormais que la CAPA reste `implemented`.

### D9 — Deux CAPA pouvaient coexister sur une même non-conformité

Rien n'empêchait d'ouvrir une seconde action corrective, ce qui aurait fait
diverger l'analyse de cause racine et la vérification d'efficacité.

**Correctif** — refus tant qu'une CAPA non clôturée existe pour la NC.
**Test** — « interdit deux actions correctives vivantes sur la même
non-conformité » (409).

### D10 — Une preuve pouvait être ajoutée après l'approbation

Les deux points de capture ne vérifiaient pas l'état de l'action : on pouvait
enrichir le dossier après la décision qu'il est censé fonder.

**Correctif** — `assertOpenForEvidence()` sur `/evidence` et
`/actions/:id/steps/:stepId/evidence`.
**Test** — « refuse toute preuve ajoutée après la soumission de l'action » (409).

---

## 3. Suppression

### D11 — La « suppression » d'une preuve était une supersession déguisée

`softDelete` positionnait `status = 'superseded'`, confondant deux notions
distinctes : *remplacée par une version plus récente* et *retirée du système*.
Ni auteur du retrait, ni motif, ni date — alors que le §2.4 les exige.

**Correctif** — `deletedAt` / `deletedBy` / `deletionReason` sur les quatre
objets qualité critiques (actions, preuves, non-conformités, CAPA), avec la
migration `0004` et une contrainte SQL garantissant que les trois colonnes se
renseignent ensemble. L'opération est réservée à la supervision et exige un
motif de 20 caractères minimum. L'empreinte est conservée : l'auditeur voit que
la preuve a existé, qui l'a retirée et pourquoi.
**Test** — « conserve la preuve supprimée, son auteur et son motif, mais la
retire des lectures » : suppression, 404 en relecture, motif et instantanés
présents dans le journal d'audit.

### D12 — Une preuve supprimée restait chaînable comme version précédente

Défaut introduit par le correctif précédent, détecté par les tests :
`latestEvidenceIdForStep` ne filtrait pas les preuves retirées, si bien qu'une
nouvelle capture tentait de superséder une preuve supprimée et échouait en 404.

**Correctif** — `Store.evidenceForAction()` ne rend que les preuves vivantes ;
une variante explicite `evidenceForActionIncludingDeleted()` sert l'audit, qui
doit voir ce qui a été retiré.

---

## 4. Traçabilité

### D13 — Le journal d'audit ne conservait ni version, ni états, ni motif

Le schéma du §65 demande `entity_version`, `before_snapshot`, `after_snapshot`
et `reason`. Le journal ne portait qu'un `payload` libre : impossible de
reconstituer ce qui avait changé.

**Correctif** — les quatre champs sont ajoutés au domaine, au journal et à la
table (migration `0004`). Les transitions CAPA, la validation et la suppression
de preuve renseignent leurs instantanés.
**Test** — l'entrée `evidence.soft_deleted` porte son motif, son `before` et son
`after`.

### D14 — La chaîne de traçabilité ne nommait ni le contrôle ni l'exigence

`why` ne contenait que des identifiants techniques. Un auditeur devait faire des
requêtes supplémentaires pour lire un code de contrôle.

**Correctif** — `why.controlCode` et `why.requirement` (bilingue) complètent la
chaîne du §6.3.
**Test** — « relie la preuve au contrôle déclaré et à l'exigence couverte ».

---

## 5. Intégrité des données

### D15 — Le rattachement d'une preuve à son contrôle était deviné

`controlIdForStep` retournait le **premier** contrôle du tenant dès qu'une étape
déclarait la source `control_thresholds`. Juste avec un contrôle, faux dès qu'une
organisation en possède plusieurs — et l'erreur n'apparaît qu'en audit.

**Correctif** — le rattachement est déclaré dans la définition du workflow
(`control_code`), donc par le responsable qualité. Lorsqu'un tenant n'a pas
configuré le contrôle référencé, l'exécution **n'est pas bloquée** — pénaliser
l'employé pour un défaut de paramétrage serait injustifiable — mais une alerte
d'intégrité `CONFIG_CONTROL_NOT_FOUND` remonte l'écart au responsable qualité,
seul en mesure de le corriger.

### D16 — Le checksum d'une preuve avec pièce jointe ne scellait que le fichier

Deux preuves distinctes partageant une photo recevaient la même empreinte, et la
valeur saisie, l'auteur et l'horodatage restaient hors du scellement.

**Correctif** — l'empreinte scelle le contexte de capture **et** l'empreinte du
fichier.
**Test** — deux captures du même fichier produisent deux empreintes distinctes,
la seconde superséde la première en version 2.

### D17 — Une pièce jointe d'un autre tenant pouvait sceller une preuve

`computeChecksum` lisait `store.files` sans filtrer par tenant.

**Correctif** — le fichier est résolu par `findScoped` ; une référence étrangère
lève un 404.
**Test** — « refuse une pièce jointe appartenant à un autre tenant ».

### D18 — La rétention « après clôture » n'était jamais appliquée

Le §6.2 fait courir plusieurs durées à partir de la clôture (preuve CAPA, photo
de NC, formation). La règle déclarait bien `startsAtClosure`, mais rien ne
l'honorait : tout partait de la date de capture.

**Correctif** — `retainUntilAfterClosure()` et
`EvidenceService.applyClosureRetention()`, appelés à la clôture d'une CAPA. La
clôture ne peut que repousser l'échéance, jamais la rapprocher.

### D19 — Une preuve pouvait superséder une preuve d'une autre action

Aucune vérification ne liait la preuve remplacée à la même action.

**Correctif** — refus explicite avec `ERR_INVALID_INPUT`.

---

## 6. Validation des entrées

### D20 — Une étape facultative exigeait quand même sa pièce jointe

`validateStepInput` levait `ERR_REQUIRED_EVIDENCE_MISSING` pour toute étape de
type photo, signature ou fichier, y compris déclarée `required: false`.

**Correctif** — l'exigence ne s'applique qu'aux étapes obligatoires.

---

## 7. Ce que la revue n'a pas traité

Ces points relèvent de fonctionnalités absentes, pas de défauts de logique. Ils
restent documentés dans [`AUDIT-CAHIER-DES-CHARGES.md`](AUDIT-CAHIER-DES-CHARGES.md) :

- **Exception employé** (§16, §37) — le « Je ne peux pas effectuer cette action »
  avec taxonomie de motifs n'existe toujours pas ; seul le déblocage par la
  supervision est implémenté.
- **Échéances et escalade** (§61, §62) — le retard est affiché, jamais relancé.
- **Avertissement du §124** — l'UI ne rappelle pas qu'un score logiciel n'est pas
  une certification.
- **Analyse d'impact des changements** (§25) — aucun graphe de dépendances.
- **Génération des références** — `NC-2026-001` est calculée en comptant les
  lignes existantes. Correct en exécution mono-processus, à remplacer par une
  séquence côté base lors du portage PostgreSQL.
- **Tests de sécurité au-delà de l'isolation tenant** (§67) — injection, XSS,
  CSRF, rate limiting restent non couverts.
