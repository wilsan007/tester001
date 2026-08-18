import { z } from 'zod';
import type { LocalizedText } from './i18n.js';

/**
 * Mapping Clauses ISO 9001 → Workflows métier — §3.1 de la spécification.
 * ISO 9001 clause → business workflow mapping — §3.1 of the specification.
 *
 * RÈGLE ABSOLUE (§1.1) : aucun texte normatif ISO protégé n'est reproduit ici.
 * On ne stocke que des identifiants de clause, des titres opérationnels rédigés
 * par l'organisation, et les identifiants des workflows métier correspondants.
 */

export interface ClauseMapping {
  clause: string;
  /** Titre opérationnel interne (reformulation, pas le texte normatif). */
  title: LocalizedText;
  /** Identifiant du workflow métier principal couvrant la clause. */
  workflowId: string;
  /** Actions opérationnelles attendues. */
  operationalActions: LocalizedText[];
}

function row(
  clause: string,
  workflowId: string,
  title: [string, string],
  actions: Array<[string, string]>,
): ClauseMapping {
  return {
    clause,
    workflowId,
    title: { fr: title[0], en: title[1] },
    operationalActions: actions.map(([fr, en]) => ({ fr, en })),
  };
}

export const CLAUSE_WORKFLOW_MAP: ClauseMapping[] = [
  row('4.1', 'WF_CONTEXT_ANALYSIS',
    ["Comprendre l'organisation et son contexte", 'Understanding the organisation and its context'],
    [['Analyse interne/externe', 'Internal/external analysis'], ['Parties intéressées', 'Interested parties'], ['Enjeux', 'Issues']]),
  row('4.2', 'WF_STAKEHOLDER_ANALYSIS',
    ['Comprendre les besoins des parties intéressées', 'Understanding interested party needs'],
    [['Identification', 'Identification'], ['Exigences', 'Requirements'], ['Surveillance', 'Monitoring']]),
  row('4.3', 'WF_SCOPE_DEFINITION',
    ['Déterminer le périmètre du SMQ', 'Determining the QMS scope'],
    [['Frontières', 'Boundaries'], ['Exclusions justifiées', 'Justified exclusions']]),
  row('4.4', 'WF_PROCESS_MAPPING',
    ['SMQ et processus', 'QMS and its processes'],
    [['Cartographie', 'Process mapping'], ['Interactions', 'Interactions'], ['Critères et méthodes', 'Criteria and methods']]),
  row('5.1', 'WF_LEADERSHIP_REVIEW',
    ['Leadership et engagement', 'Leadership and commitment'],
    [['Revue de direction', 'Management review'], ['Allocation des ressources', 'Resource allocation'], ['Culture qualité', 'Quality culture']]),
  row('5.2', 'WF_POLICY_MANAGEMENT',
    ['Politique qualité', 'Quality policy'],
    [['Rédaction', 'Drafting'], ['Diffusion', 'Communication'], ['Mise à jour', 'Update'], ['Alignement stratégique', 'Strategic alignment']]),
  row('5.3', 'WF_RACI_DEFINITION',
    ['Rôles, responsabilités et autorités', 'Roles, responsibilities and authorities'],
    [['Attribution', 'Assignment'], ['Communication', 'Communication'], ['Habilitation', 'Authorisation']]),
  row('6.1', 'WF_RISK_OPPORTUNITY',
    ['Actions pour traiter les risques et opportunités', 'Actions to address risks and opportunities'],
    [['Identification', 'Identification'], ['Évaluation', 'Assessment'], ["Plan d'action", 'Action plan'], ['Revue', 'Review']]),
  row('6.2', 'WF_OBJECTIVE_PLANNING',
    ['Objectifs qualité', 'Quality objectives'],
    [['SMART', 'SMART'], ["Plan d'action", 'Action plan'], ['Indicateurs', 'Indicators']]),
  row('6.3', 'WF_CHANGE_PLANNING',
    ['Planification des changements', 'Planning of changes'],
    [['Impact', 'Impact'], ['Ressources', 'Resources'], ['Séquence', 'Sequencing']]),
  row('7.1', 'WF_RESOURCE_PROVISION',
    ['Ressources', 'Resources'],
    [['Besoins', 'Needs'], ['Disponibilité', 'Availability'], ['Infrastructure', 'Infrastructure'], ['Environnement', 'Environment']]),
  row('7.2', 'WF_COMPETENCY_MANAGEMENT',
    ['Compétences', 'Competence'],
    [['Besoins', 'Needs'], ['Formation', 'Training'], ['Évaluation', 'Evaluation'], ['Registre', 'Register']]),
  row('7.3', 'WF_AWARENESS_PROGRAM',
    ['Prise de conscience', 'Awareness'],
    [['Culture qualité', 'Quality culture'], ['Éthique', 'Ethics'], ['Politique', 'Policy'], ['Conséquences', 'Consequences']]),
  row('7.4', 'WF_COMMUNICATION_PLAN',
    ['Communication', 'Communication'],
    [['Contenu', 'Content'], ['Moment', 'Timing'], ['Interlocuteur', 'Audience'], ['Canal', 'Channel']]),
  row('7.5', 'WF_DOCUMENT_CONTROL',
    ['Informations documentées', 'Documented information'],
    [['Création', 'Creation'], ['Revue', 'Review'], ['Approbation', 'Approval'], ['Distribution', 'Distribution'], ['Archivage', 'Archiving']]),
  row('8.1', 'WF_OPERATIONAL_PLANNING',
    ['Planification et maîtrise opérationnelles', 'Operational planning and control'],
    [['Critères', 'Criteria'], ['Contrôles', 'Controls'], ['Ressources', 'Resources'], ['Preuves', 'Evidence']]),
  row('8.2', 'WF_REQUIREMENTS_REVIEW',
    ['Exigences relatives aux produits/services', 'Requirements for products and services'],
    [['Compréhension', 'Understanding'], ['Capacité', 'Capability'], ['Modification', 'Change']]),
  row('8.3', 'WF_DESIGN_CONTROL',
    ['Conception et développement', 'Design and development'],
    [['Planification', 'Planning'], ['Entrées', 'Inputs'], ['Sorties', 'Outputs'], ['Revues', 'Reviews'], ['Validation', 'Validation'], ['Changements', 'Changes']]),
  row('8.4', 'WF_SUPPLIER_CONTROL',
    ['Maîtrise des processus externes', 'Control of externally provided processes'],
    [['Évaluation', 'Evaluation'], ['Sélection', 'Selection'], ['Surveillance', 'Monitoring'], ['CAPA fournisseur', 'Supplier CAPA']]),
  row('8.5', 'WF_PRODUCTION_CONTROL',
    ['Maîtrise de la production et du service', 'Production and service provision'],
    [['Suivi', 'Monitoring'], ['Identification', 'Identification'], ['Propriété client', 'Customer property'], ['Préservation', 'Preservation']]),
  row('8.6', 'WF_RELEASE_CONTROL',
    ['Libération des produits/services', 'Release of products and services'],
    [['Vérification', 'Verification'], ['Critères', 'Criteria'], ['Preuves', 'Evidence'], ['Traçabilité', 'Traceability']]),
  row('8.7', 'WF_NC_HANDLING',
    ['Maîtrise des sorties non conformes', 'Control of nonconforming outputs'],
    [['Identification', 'Identification'], ['Isolement', 'Segregation'], ['Action', 'Action'], ['Registre', 'Register']]),
  row('9.1', 'WF_MONITORING_ANALYSIS',
    ['Surveillance, mesure et analyse', 'Monitoring, measurement and analysis'],
    [['Indicateurs', 'Indicators'], ['Méthodes', 'Methods'], ['Revue', 'Review'], ['Résultats', 'Results']]),
  row('9.2', 'WF_INTERNAL_AUDIT',
    ['Audit interne', 'Internal audit'],
    [['Planification', 'Planning'], ['Préparation', 'Preparation'], ['Conduite', 'Conduct'], ['Rapport', 'Report'], ['Suivi', 'Follow-up']]),
  row('9.3', 'WF_MANAGEMENT_REVIEW',
    ['Revue de direction', 'Management review'],
    [['Entrées', 'Inputs'], ['Sorties', 'Outputs'], ['Décisions', 'Decisions'], ['Actions', 'Actions']]),
  row('10.1', 'WF_CONTINUAL_IMPROVEMENT',
    ['Amélioration', 'Improvement'],
    [['Opportunités', 'Opportunities'], ['Actions', 'Actions'], ['Résultats', 'Results']]),
  row('10.2', 'WF_CORRECTIVE_ACTION',
    ['Non-conformité et action corrective', 'Nonconformity and corrective action'],
    [['Réaction', 'Reaction'], ['Évaluation', 'Evaluation'], ['Cause racine', 'Root cause'], ['CAPA', 'CAPA'], ['Efficacité', 'Effectiveness']]),
  row('10.3', 'WF_SYSTEM_IMPROVEMENT',
    ['Amélioration continue du SMQ', 'Continual improvement of the QMS'],
    [['Performance', 'Performance'], ['Changement', 'Change'], ['Innovation', 'Innovation']]),
];

export const clauseSchema = z
  .string()
  .regex(/^(4|5|6|7|8|9|10)\.\d+$/, 'Clause ISO 9001 attendue au format « 4.1 » / ISO 9001 clause expected as "4.1"');

export function findClause(clause: string): ClauseMapping | undefined {
  return CLAUSE_WORKFLOW_MAP.find((entry) => entry.clause === clause);
}

export function findClauseByWorkflow(workflowId: string): ClauseMapping | undefined {
  return CLAUSE_WORKFLOW_MAP.find((entry) => entry.workflowId === workflowId);
}

/**
 * Matrice des preuves par clause — Annexe A.
 * Evidence matrix per clause — Appendix A.
 */
export interface EvidenceMatrixRow {
  clause: string;
  operationalRequirement: LocalizedText;
  evidenceType: LocalizedText;
  frequency: LocalizedText;
  responsibleRole: string;
}

function matrixRow(
  clause: string,
  responsibleRole: string,
  requirement: [string, string],
  evidenceType: [string, string],
  frequency: [string, string],
): EvidenceMatrixRow {
  return {
    clause,
    responsibleRole,
    operationalRequirement: { fr: requirement[0], en: requirement[1] },
    evidenceType: { fr: evidenceType[0], en: evidenceType[1] },
    frequency: { fr: frequency[0], en: frequency[1] },
  };
}

export const EVIDENCE_MATRIX: EvidenceMatrixRow[] = [
  matrixRow('4.1', 'process_owner', ['Analyse du contexte', 'Context analysis'], ['Document structuré', 'Structured document'], ['Annuelle', 'Annual']),
  matrixRow('4.2', 'quality_manager', ['Parties intéressées', 'Interested parties'], ['Tableau versionné', 'Versioned table'], ['Annuelle', 'Annual']),
  matrixRow('5.1', 'site_manager', ['Engagement de la direction', 'Leadership commitment'], ['Compte-rendu + photos', 'Report + photos'], ['Trimestrielle', 'Quarterly']),
  matrixRow('5.2', 'quality_manager', ['Politique qualité', 'Quality policy'], ['Document approuvé + preuve de diffusion', 'Approved document + distribution evidence'], ['À chaque révision', 'On each revision']),
  matrixRow('6.1', 'process_owner', ['Risques et opportunités', 'Risks and opportunities'], ['Registre + évaluation', 'Register + assessment'], ['Annuelle', 'Annual']),
  matrixRow('7.2', 'site_manager', ['Compétences', 'Competence'], ['Matrice + plans de formation', 'Matrix + training plans'], ['Annuelle', 'Annual']),
  matrixRow('7.3', 'site_manager', ['Prise de conscience', 'Awareness'], ['Attestations + compte-rendu de brief', 'Attendance records + briefing report'], ['Mensuelle', 'Monthly']),
  matrixRow('7.5', 'document_controller', ['Documents', 'Documents'], ['Liste maîtrisée + revues', 'Controlled list + reviews'], ['Continue', 'Continuous']),
  matrixRow('8.5', 'operator', ['Contrôle de production', 'Production control'], ['Mesures + photos + traçabilité', 'Measurements + photos + traceability'], ['Par fréquence de contrôle', 'Per control frequency']),
  matrixRow('8.7', 'operator', ['Non-conformité', 'Nonconformity'], ['Fiche NC + photos + décision', 'NC record + photos + disposition'], ["À l'événement", 'Event-driven']),
  matrixRow('9.2', 'lead_auditor', ['Audit interne', 'Internal audit'], ['Plan + checklist + rapport', 'Plan + checklist + report'], ['Annuelle', 'Annual']),
  matrixRow('9.3', 'site_manager', ['Revue de direction', 'Management review'], ['Dossier + compte-rendu + actions', 'Input pack + minutes + actions'], ['Annuelle', 'Annual']),
  matrixRow('10.2', 'quality_manager', ['CAPA', 'CAPA'], ["Fiche CAPA + preuves + efficacité", 'CAPA record + evidence + effectiveness'], ["À l'événement", 'Event-driven']),
];
