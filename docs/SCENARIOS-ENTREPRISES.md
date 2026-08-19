# Deux entreprises en première certification ISO 9001

Ce document décrit les deux organisations simulées dans la plateforme, et
surtout **d'où viennent leurs chiffres**. Une simulation dont les paramètres ne
sont pas justifiés ne vaut pas mieux qu'un jeu de données aléatoire.

---

## 1. Avertissement sur la nature des chiffres

Les durées, charges, jours d'audit et coûts sont des **hypothèses de
modélisation** calées sur les pratiques courantes du marché européen. Elles ne
sont pas normatives :

- **L'ISO ne fixe ni durée de projet, ni tarif.** La norme décrit des exigences,
  pas un calendrier ni un budget.
- **Les jours d'audit** dépendent de l'effectif, de la complexité, du nombre de
  sites et de l'organisme. Les valeurs retenues ici suivent la logique des
  grilles d'accréditation (l'audit croît avec l'effectif, moins que
  proportionnellement) sans prétendre reproduire une table officielle.
- **Les tarifs** varient fortement selon le pays, l'organisme et l'année. Les
  ordres de grandeur retenus correspondent à un marché français récent.
- **Les durées de projet** observées vont de six mois pour une petite structure
  décidée à plus de dix-huit mois lorsque le projet est mené sans priorité.

Chaque paramètre est ci-dessous accompagné du raisonnement qui l'a fixé. Ils
sont tous modifiables dans `packages/server/src/db/scenarios/`, et le script
`npm run scenario:report -w @cep/server` recalcule l'ensemble.

---

## 2. Les deux organisations

| | **Groupe Verdier Industries** | **Novaplast Ouest** |
| --- | --- | --- |
| Activité | Mécanique de précision et traitement de surface | Injection plastique technique |
| Sites | 3 (Saint-Étienne, Roanne, Annecy) | 1 (Nantes) |
| Effectif | 187 | 62 |
| Motif du projet | Exigence contractuelle d'un donneur d'ordre ferroviaire | Référencement chez deux clients automobiles |
| Lancement | 6 octobre 2025 | 12 janvier 2026 |
| Certificat visé | 26 octobre 2026 | 12 octobre 2026 |
| Durée | 12,6 mois | 9,0 mois |
| Conseil externe | 12 jours | 6 jours |
| Audit de certification | 8 jours (2 + 6) | 4 jours (1 + 3) |
| Sites audités à l'initial | 2 sur 3 | 1 sur 1 |
| Charge interne | 148 jours-homme | 74 jours-homme |
| Coût externe | 25 200 € | 12 000 € |
| Coût complet | 72 560 € | 33 460 € |

Le rapport entre les deux n'est pas linéaire, et c'est le point intéressant :
Verdier a trois fois plus de salariés que Novaplast mais un projet seulement
40 % plus long, deux fois plus de conseil, et un coût externe deux fois
supérieur. **La complexité vient du nombre de sites, pas de l'effectif.**

---

## 3. Justification des paramètres

### Durée du projet

| Paramètre | Verdier | Novaplast | Raisonnement |
| --- | --- | --- | --- |
| Diagnostic initial | 3 sem. | 2 sem. | Un diagnostic multi-site impose de se déplacer et de comparer trois façons de travailler |
| Cadrage | 3 sem. | 2 sem. | Le périmètre multi-site demande un arbitrage : certificat unique ou certificats séparés |
| Construction du système | 16 sem. | 11 sem. | La phase la plus longue. En multi-site, l'enjeu n'est pas d'écrire mais d'**harmoniser** sans imposer |
| Déploiement et formation | 14 sem. | 9 sem. | Il faut au moins deux à trois mois de preuves d'exécution avant d'oser un audit |
| Audit interne | 5 sem. | 3 sem. | Trois sites à auditer contre un seul |
| Revue de direction | 2 sem. | 1 sem. | Préparation du dossier, puis séance |
| Étape 1 → étape 2 | 6 sem. | 5 sem. | Délai usuel de quatre à douze semaines, le temps de traiter les points de l'étape 1 |
| Décision et certificat | 4 sem. | 4 sem. | Revue technique indépendante puis émission |

**Pourquoi pas plus court ?** Le facteur limitant n'est pas la rédaction mais
l'accumulation de preuves : un auditeur veut voir un système qui a vécu, pas un
classeur. Trois mois d'exécution est un minimum défendable.

**Pourquoi pas plus long ?** Les deux entreprises ont une échéance externe — un
contrat, un référencement. C'est le cas de figure le plus courant, et celui qui
tient les projets.

### Jours d'audit de certification

L'audit initial se déroule en deux étapes : l'étape 1 vérifie que le système
existe et qu'il est auditable, l'étape 2 vérifie qu'il est appliqué et efficace.

- **Novaplast, 62 salariés, mono-site** : 1 jour en étape 1, 3 jours en étape 2.
- **Verdier, 187 salariés, 3 sites** : 2 jours en étape 1, 6 jours en étape 2.

L'écart n'est pas proportionnel à l'effectif : le temps d'audit croît nettement
moins vite que la taille, mais chaque site échantillonné ajoute du déplacement
et de la vérification locale.

### Échantillonnage des sites

Pour un certificat multi-site, l'organisme **n'audite pas tous les sites** la
première année. La fonction centrale est toujours auditée, et un échantillon de
sites est retenu — de l'ordre de la racine carrée du nombre de sites, arrondie
au supérieur. Pour Verdier : trois sites, soit deux audités à l'initial (le
siège de Saint-Étienne et Roanne), Annecy étant couvert par l'audit de
surveillance de l'année suivante.

C'est modélisé explicitement (`sampledSiteCount`) et testé : un scénario qui
auditerait les trois sites la première année serait faux.

### Charge interne

| | Verdier | Novaplast |
| --- | --- | --- |
| Charge totale | 148 j | 74 j |
| Rapport à la charge de conseil | ×12 | ×12 |

Le rapport de un à douze entre conseil et charge interne est le point que les
directions sous-estiment le plus souvent. Le consultant apporte la méthode ; le
système est construit par l'organisation. Un projet où la charge interne
n'excède pas trois fois la charge de conseil produit un système écrit par un
tiers, que personne n'applique — c'est la première cause d'écart majeur en
audit initial.

Cette proportion est asservie par un test.

### Coûts

| Poste | Verdier | Novaplast |
| --- | --- | --- |
| Conseil | 12 j × 1 150 € = 13 800 € | 6 j × 1 050 € = 6 300 € |
| Certification | 8 j × 1 250 € = 10 000 € | 4 j × 1 200 € = 4 800 € |
| Frais de dossier | 1 400 € | 900 € |
| **Sous-total externe** | **25 200 €** | **12 000 €** |
| Charge interne valorisée | 148 j × 320 € = 47 360 € | 74 j × 290 € = 21 460 € |
| **Coût complet** | **72 560 €** | **33 460 €** |

Le coût externe est la trésorerie ; le coût complet est la réalité économique.
Afficher les deux évite la mauvaise surprise classique : « la certification nous
a coûté 12 000 € » alors que trois personnes y ont passé un tiers de leur temps
pendant neuf mois.

---

## 4. Ce que contient l'historique généré

| | Verdier | Novaplast |
| --- | --- | --- |
| Actions | 187 | 78 |
| Preuves scellées | 699 | 290 |
| Non-conformités | 13 (dont 6 créées automatiquement par garde-fou) | 8 (dont 3 automatiques) |
| Actions correctives | 8 | 6 |
| Utilisateurs nommés | 12 | 8 |
| Contrôles opérationnels | 3 (un par site) | 1 |
| Exigences rattachées | 28 | 28 |

Les actions sont réparties sur les phases : approuvées lorsque leur échéance est
passée et la phase close, en cours dans la phase courante, quelques-unes en
retard ou bloquées. Les non-conformités sont datées à la semaine où elles ont
été relevées, et les actions correctives sont laissées **à des stades
différents** — closes, en attente de vérification d'efficacité, et l'une rouverte
faute de résultat. Une organisation réelle n'a jamais toutes ses CAPA au même
point.

### Les constats rejoués

Ils sont choisis parmi les écarts les plus fréquents en première certification :

- **Maîtrise documentaire** — version périmée en circulation, fiches sans indice.
  C'est le premier motif d'écart, systématiquement.
- **Métrologie** — sonde de régulation absente du plan d'étalonnage. Chez
  Verdier, cette CAPA est **rouverte** : la première correction n'a pas suffi.
- **Fournisseurs** — réévaluation annuelle non conduite, fournisseur unique sans
  plan de secours.
- **Surveillance et mesure** — indicateurs relevés sans analyse de tendance,
  satisfaction client non mesurée.
- **Indépendance de l'auditeur interne** — chez Novaplast, l'unique auditrice a
  audité un processus qu'elle exécute en partie. C'est le travers classique de
  la PME mono-site.
- **Compétences** — efficacité des formations jamais évaluée, critères de
  compétence non définis.

---

## 5. Un point d'architecture que la simulation a révélé

Faire cohabiter trois sites aux paramètres incompatibles a mis au jour une
limite : **les seuils des garde-fous étaient figés dans le workflow**
(`condition: value > 4`). Une chambre froide à 4 °C, un bain de dégraissage à
65 °C et une matière injectée à 240 °C ne pouvaient donc pas partager le même
workflow — ce qui contredisait le principe selon lequel les seuils sont lus dans
la table des contrôles et jamais ailleurs.

Deux corrections en découlent :

1. **Les conditions référencent le contrôle** : `value > control.max`. La borne
   est résolue à l'exécution depuis le contrôle du site.
2. **Un contrôle appartient à un site.** Un même code (`CTRL_PARAM_CRITIQUE`)
   est instancié trois fois chez Verdier, avec trois unités et trois plages.
   `controlByCode` résout le contrôle du site avant le contrôle transverse.

Un garde-fou dont la borne n'est pas renseignée n'est plus réputé « non
déclenché » : il remonte une alerte d'intégrité au responsable qualité, parce
qu'un garde-fou muet est pire qu'un garde-fou absent.

---

## 6. Reproduire et modifier

```bash
# Rapport de contrôle : durées, budgets, volumes
npm run scenario:report -w @cep/server

# Tests de plausibilité et de cohérence du scénario
npx vitest run --root packages/server src/__tests__/scenarios.test.ts
```

Les jeux de données sont déterministes : la graine (`randomSeed`) fixe
l'historique, si bien qu'une modification de paramètre se lit dans le rapport
sans bruit aléatoire.

Les tests refusent notamment : une preuve produite avant le lancement du projet,
une action approuvée par son propre exécutant, une CAPA clôturée sans efficacité
démontrée, une action bloquée sans non-conformité associée, une valeur relevée
hors des bornes du contrôle de son site, ou un projet mono-site plus long qu'un
projet multi-site.
