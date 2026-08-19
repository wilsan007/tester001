import type { LocalizedText } from './i18n.js';

/**
 * Programme de mise en conformité ISO 9001 — première certification.
 * ISO 9001 compliance programme — first-time certification.
 *
 * Le cahier des charges décrit l'exécution du système une fois en place. Il
 * manquait la phase amont : le chemin qu'une organisation parcourt entre la
 * décision de se certifier et l'obtention du certificat. Cette entité le porte,
 * afin que le tableau de bord montre où en est réellement le projet.
 *
 * Les durées, charges et coûts sont des HYPOTHÈSES DE MODÉLISATION calées sur
 * les pratiques courantes du marché ; elles sont documentées et discutables
 * dans `docs/SCENARIOS-ENTREPRISES.md`. Aucune n'est présentée comme une donnée
 * normative : l'ISO ne fixe ni durée de projet, ni tarif.
 */

/** Phases d'un projet de première certification. */
export const PROGRAMME_PHASES = [
  'gap_analysis',
  'planning',
  'documentation',
  'deployment',
  'internal_audit',
  'management_review',
  'stage_1',
  'stage_2',
  'certified',
] as const;

export type ProgrammePhaseKey = (typeof PROGRAMME_PHASES)[number];

export const PHASE_LABELS: Record<ProgrammePhaseKey, LocalizedText> = {
  gap_analysis: { fr: 'Diagnostic initial', en: 'Gap analysis' },
  planning: { fr: 'Cadrage et planification', en: 'Scoping and planning' },
  documentation: { fr: 'Construction du système', en: 'System build-up' },
  deployment: { fr: 'Déploiement et formation', en: 'Deployment and training' },
  internal_audit: { fr: 'Audit interne', en: 'Internal audit' },
  management_review: { fr: 'Revue de direction', en: 'Management review' },
  stage_1: { fr: 'Audit de certification — étape 1', en: 'Certification audit — stage 1' },
  stage_2: { fr: 'Audit de certification — étape 2', en: 'Certification audit — stage 2' },
  certified: { fr: 'Certificat délivré', en: 'Certificate issued' },
};

export type PhaseStatus = 'done' | 'in_progress' | 'planned';

export interface ProgrammePhase {
  key: ProgrammePhaseKey;
  /** Début et fin planifiés, au format ISO 8601 (date seule). */
  plannedStart: string;
  plannedEnd: string;
  /** Fin réelle, renseignée lorsque la phase est terminée. */
  actualEnd: string | null;
  status: PhaseStatus;
  /** Charge interne consommée ou prévue, en jours-homme. */
  internalEffortDays: number;
  /** Charge de conseil externe, en jours. */
  consultingDays: number;
  /** Objectif de la phase, tel qu'il serait écrit dans une lettre de mission. */
  objective: LocalizedText;
  /** Livrables attendus en fin de phase. */
  deliverables: LocalizedText[];
}

export interface ProgrammeMilestone {
  key: string;
  label: LocalizedText;
  date: string;
  achieved: boolean;
  /** Précision utile à la direction (nombre de jours d'audit, écarts relevés…). */
  detail: LocalizedText | null;
}

/** Hypothèses économiques du projet, en euros. */
export interface ProgrammeBudget {
  currency: 'EUR';
  consultingDayRate: number;
  consultingDays: number;
  /** Jours d'audit facturés par l'organisme certificateur (étapes 1 et 2). */
  certificationAuditDays: number;
  certificationDayRate: number;
  /** Frais de dossier et d'émission du certificat. */
  certificationFixedFees: number;
  /** Charge interne totale, en jours-homme, valorisée à titre indicatif. */
  internalEffortDays: number;
  internalDayCost: number;
}

export interface ImplementationProgramme {
  id: string;
  tenantId: string;
  /** Motif réel du lancement du projet — il conditionne les arbitrages. */
  driver: LocalizedText;
  standard: 'ISO9001';
  kickoffDate: string;
  targetCertificationDate: string;
  /** Nombre de sites dans le périmètre de certification. */
  siteCount: number;
  /**
   * Sites échantillonnés lors de l'audit initial. Pour un certificat multi-site,
   * l'organisme n'audite pas tous les sites la première année ; les autres sont
   * couverts par les audits de surveillance.
   */
  sampledSiteCount: number;
  employeeCount: number;
  phases: ProgrammePhase[];
  milestones: ProgrammeMilestone[];
  budget: ProgrammeBudget;
}

/** Avancement du programme, exprimé en phases terminées. */
export function programmeProgress(programme: ImplementationProgramme): {
  completedPhases: number;
  totalPhases: number;
  ratio: number;
  currentPhase: ProgrammePhase | null;
} {
  const completed = programme.phases.filter((phase) => phase.status === 'done').length;
  const current = programme.phases.find((phase) => phase.status === 'in_progress') ?? null;
  return {
    completedPhases: completed,
    totalPhases: programme.phases.length,
    ratio: Number((completed / (programme.phases.length || 1)).toFixed(2)),
    currentPhase: current,
  };
}

/** Coût complet du projet, hors charge interne puis charge interne incluse. */
export function programmeCost(budget: ProgrammeBudget): {
  external: number;
  internal: number;
  total: number;
} {
  const external =
    budget.consultingDayRate * budget.consultingDays +
    budget.certificationDayRate * budget.certificationAuditDays +
    budget.certificationFixedFees;
  const internal = budget.internalEffortDays * budget.internalDayCost;
  return { external, internal, total: external + internal };
}
