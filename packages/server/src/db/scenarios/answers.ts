import type { StepDefinition } from '@cep/shared';

/**
 * Contenus de réponse plausibles pour rejouer un historique.
 *
 * Une preuve vide ou remplie de « lorem ipsum » ne démontre rien et rend le jeu
 * de données inutilisable pour juger de l'ergonomie. Les réponses ci-dessous
 * sont rédigées comme le ferait un pilote de processus : concrètes, situées, et
 * calibrées pour satisfaire les règles de validation du workflow.
 */

/** Réponses rédigées pour les étapes structurantes du système. */
const HANDWRITTEN: Record<string, string> = {
  ST_CTX_001_01:
    "Organisation en trois ateliers avec un encadrement de proximité stable. Deux savoir-faire reposent sur une seule personne : le réglage des machines à commande numérique et la lecture des plans clients. La culture de signalement progresse mais reste inégale entre les équipes de jour et de nuit.",
  ST_CTX_001_02:
    "Donneurs d'ordre exigeant la certification sous douze mois, tension persistante sur les délais d'approvisionnement en matière, évolution de la réglementation sur les substances utilisées en traitement de surface, et concurrence accrue des ateliers d'Europe centrale sur les séries moyennes.",
  ST_STK_001_01:
    "Clients industriels sous contrat cadre, donneur d'ordre ferroviaire, fournisseurs de matière et de traitement, organisme certificateur, inspection du travail et collectivité pour les autorisations d'exploiter. Aucune partie intéressée nouvelle depuis la revue précédente.",
  ST_STK_001_02:
    "Le donneur d'ordre ferroviaire exige la traçabilité complète des lots et un préavis de trente jours sur tout changement de procédé. Le suivi est assuré par la revue mensuelle des indicateurs de livraison et par la revue de contrat à chaque commande.",
  ST_SCOPE_001_01:
    "Le périmètre couvre la conception d'outillage, l'usinage, le traitement de surface et l'assemblage réalisés sur les sites du groupe. La logistique aval est confiée à un prestataire et reste pilotée au titre de la maîtrise des processus externalisés.",
  ST_PROC_001_01:
    "Le processus reçoit les commandes et les plans clients, produit des pièces conformes accompagnées de leur dossier de traçabilité, et alimente en aval le contrôle final et l'expédition. Il dépend en amont des achats de matière et de la planification.",
  ST_PROC_001_02:
    "La maîtrise repose sur la validation du premier article, le contrôle en cours de production selon la fréquence définie, et le contrôle final avant libération. Le taux de rebut hebdomadaire et le nombre de retouches servent d'indicateurs.",
  ST_LEAD_001_02:
    "Point fort : les opérateurs de nuit signalent spontanément les dérives de réglage. Opportunité : l'affichage des indicateurs qualité en atelier date de plusieurs mois et n'est plus lu.",
  ST_LEAD_001_03:
    "Reconnaissance publique en réunion mensuelle d'un opérateur ayant bloqué un lot douteux malgré la pression sur le délai, et rappel écrit que l'intégrité des relevés prime sur l'atteinte des cadences.",
  ST_RACI_001_01:
    "Chaque processus dispose d'un pilote nommé. La responsabilité de la veille réglementaire n'était rattachée à personne : elle est confiée au responsable qualité avec revue trimestrielle.",
  ST_OBJ_001_01:
    "Réduire le taux de non-conformité interne, qui pèse directement sur les délais de livraison annoncés aux donneurs d'ordre et donc sur la satisfaction client inscrite dans la politique qualité.",
  ST_OBJ_001_02: "Taux de non-conformité interne, calculé sur les déclarations de production mensuelles.",
  ST_RISK_001_01:
    "Rupture d'approvisionnement en matière certifiée sur les nuances spécifiques au ferroviaire, avec un fournisseur unique qualifié et un délai de requalification estimé à quatre mois.",
  ST_CHG_001_01:
    "Remplacement du fournisseur de traitement thermique, l'actuel arrêtant cette prestation en fin d'année.",
  ST_CHG_001_02:
    "Processus impactés : achats, traitement de surface, contrôle final. Documents à revoir : gamme de contrôle et fiche de qualification fournisseur. Compétences : les contrôleurs devront être formés au nouveau mode opératoire. Risque introduit : dérive de dureté non détectée lors de la montée en cadence.",
  ST_RES_001_01:
    "Deux recrutements en production sont engagés, le renouvellement du banc de mesure tridimensionnel est budgété, et l'éclairage du poste de contrôle final doit être repris avant l'hiver.",
  ST_COMP_001_01:
    "Trois postes critiques sans doublure : réglage des machines à commande numérique, pilotage des bains de traitement, et lecture des plans clients complexes. Les titulaires sont compétents, la continuité ne l'est pas.",
  ST_COMP_001_04:
    "Les formations au réglage ont produit un effet mesurable : le nombre de retouches après premier article a diminué sur les deux derniers trimestres. La formation à la lecture de plans n'a pas encore été suivie d'évaluation.",
  ST_AWARE_001_01:
    "Brief qualité de cinq minutes en début de poste sur le traitement des écarts, appuyé sur un cas réel survenu le mois précédent, animé par le pilote du processus.",
  ST_AWARE_001_03:
    "Rappel en réunion d'équipe que les relevés de contrôle ne doivent jamais être complétés a posteriori, avec explication de ce qu'un auditeur vérifie et pourquoi la sincérité du relevé protège l'opérateur.",
  ST_COM_001_01:
    "Résultats de l'audit interne et plan d'action associé, communiqués aux pilotes de processus et aux équipes des ateliers concernés.",
  ST_OPS_001_01:
    "Critères d'acceptation issus du plan client : cotes fonctionnelles sous tolérance, état de surface conforme à la gamme, absence de trace de reprise visible. Le donneur d'ordre ferroviaire ajoute une exigence de traçabilité matière par lot.",
  ST_OPS_001_02:
    "Validation du premier article, contrôle en cours selon la fréquence de la gamme, contrôle final documenté avant libération.",
  ST_REQ_001_01:
    "Exigences exprimées : cotes et état de surface du plan, délai contractuel. Exigences non formulées mais nécessaires : protection anticorrosion pour le transport maritime. Exigences légales : substances soumises à autorisation en traitement de surface.",
  ST_REQ_001_03:
    "Le plan a évolué en indice C : la gamme de contrôle et la fiche d'instruction du poste ont été mises à jour et rediffusées.",
  ST_DES_001_01:
    "Exigences fonctionnelles issues du cahier des charges client, contraintes réglementaires sur les substances, et retour d'expérience de la conception précédente sur la tenue en fatigue.",
  ST_DES_001_04: "Reprise du congé de raccordement pour améliorer la tenue en fatigue, sans effet sur les cotes d'interface.",
  ST_SUP_001_01:
    "Sélection sur la capacité technique démontrée, la ponctualité de livraison et la fourniture systématique du certificat matière. Surveillance par le taux de conformité des livraisons et le traitement des écarts.",
  ST_CAPA_001_01:
    "Ligne arrêtée dès la détection, lot isolé en zone de quarantaine et identifié, donneur d'ordre informé le jour même du risque de décalage de livraison.",
  ST_CAPA_001_03:
    "Analyse par les cinq pourquoi : la dérive n'a pas été détectée car la sonde de régulation n'était pas incluse dans le plan d'étalonnage, lui-même construit à partir d'une liste d'équipements incomplète.",
  ST_CAPA_001_04:
    "Compléter le plan d'étalonnage à partir de l'inventaire physique des équipements de mesure, et instaurer une vérification annuelle de l'exhaustivité de cet inventaire par le responsable qualité.",
  ST_MON_001_03:
    "Le taux de non-conformité recule sur les six derniers mois, principalement grâce à la stabilisation des réglages après formation. La satisfaction client reste sous la cible en raison de deux retards de livraison liés à l'approvisionnement matière.",
  ST_AUDIT_001_01:
    "Points à auditer : maîtrise des équipements de mesure, traçabilité des lots, traitement des non-conformités. Documents à consulter : plan d'étalonnage, gammes de contrôle, registre des écarts. Personnes à rencontrer : pilote production, contrôleur final, magasinier.",
  ST_AUDIT_001_03:
    "Constat de non-conformité mineure : deux équipements de mesure utilisés en production ne figurent pas au plan d'étalonnage. Preuve : relevé d'inventaire du poste de contrôle comparé au plan en vigueur. Opportunité d'amélioration : les gammes de contrôle ne rappellent pas l'identifiant de l'équipement à utiliser.",
  ST_MR_001_03:
    "Décision d'allouer un budget de renouvellement du banc de mesure au premier trimestre, pilotée par le directeur de site, échéance fin mars. Décision de renforcer la double compétence sur le réglage, pilotée par les ressources humaines, échéance fin juin.",
  ST_IMPR_001_02:
    "Automatiser la saisie des relevés de contrôle depuis les instruments connectés, afin de supprimer la ressaisie et de fiabiliser l'horodatage des mesures.",
  ST_IMPR_001_03:
    "Coût d'acquisition et d'intégration estimé sur deux postes pilotes, bénéfice attendu sur le temps de saisie et sur la fiabilité des relevés, risque de mise en œuvre limité car réversible, délai de trois mois.",
  ST_SYS_001_02:
    "Le système gagnerait à intégrer les relevés issus des instruments connectés et à automatiser la relance des actions en retard, deux points qui pèsent aujourd'hui sur la charge administrative du responsable qualité.",
  ST_SYS_001_03:
    "Priorité au déploiement de la saisie automatisée des relevés, pilotée par le responsable qualité, échéance fin du deuxième trimestre.",
  ST_DOC_001_04: 'maintenu',
};

/** Fragments servant à composer une réponse plausible pour les autres étapes. */
const FALLBACK_FRAGMENTS = [
  "Le point a été vérifié sur le terrain avec le pilote du processus concerné",
  "les constats ont été consignés le jour même",
  "les écarts relevés ont été rattachés au plan d'action en cours",
  "la situation sera réexaminée lors de la prochaine revue de processus",
  "aucun élément nouveau n'appelle de modification du système à ce stade",
];

function composeAnswer(minLength: number): string {
  let text = '';
  let index = 0;
  while (text.length < minLength) {
    text += (text ? ', ' : '') + FALLBACK_FRAGMENTS[index % FALLBACK_FRAGMENTS.length];
    index += 1;
  }
  return `${text}.`;
}

/** Longueur minimale exigée par la règle de validation, s'il y en a une. */
function minLengthOf(step: StepDefinition): number {
  const rule = step.validationRule;
  if (!rule?.startsWith('min_length:')) return 0;
  return Number(rule.slice('min_length:'.length));
}

/** Réponse textuelle d'une étape, calibrée pour passer la validation. */
export function textAnswerFor(step: StepDefinition): string {
  const handwritten = HANDWRITTEN[step.stepId];
  const minLength = minLengthOf(step);
  if (handwritten && handwritten.length >= minLength) return handwritten;
  if (handwritten) return `${handwritten} ${composeAnswer(minLength - handwritten.length)}`;
  return composeAnswer(Math.max(minLength, 60));
}
