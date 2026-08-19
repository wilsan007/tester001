import type {
  LocalizedText,
  ProgrammeBudget,
  ProgrammePhaseKey,
  Role,
} from '@cep/shared';

/**
 * Description d'une entreprise engagée dans une première certification.
 *
 * Le générateur (`builder.ts`) transforme cette description en jeu de données
 * complet : organisation, référentiel opérationnel, actions datées, preuves,
 * non-conformités et actions correctives.
 */

export interface SiteSpec {
  code: string;
  name: string;
  activity: LocalizedText;
  headcount: number;
  /** Site principal : il porte les fonctions centrales du système. */
  isHeadquarters: boolean;
  /** Audité lors de la certification initiale, ou couvert en surveillance. */
  sampledAtInitialAudit: boolean;
}

export interface PersonSpec {
  fullName: string;
  role: Role;
  siteCode: string;
  /** Fonction telle qu'elle figure à l'organigramme. */
  jobTitle: LocalizedText;
}

export interface ProcessSpec {
  code: string;
  name: LocalizedText;
  siteCode: string | null;
  /** Famille de la cartographie : pilotage, réalisation ou support. */
  family: 'pilotage' | 'realisation' | 'support';
}

export interface ControlSpec {
  code: string;
  name: LocalizedText;
  siteCode: string | null;
  processCode: string | null;
  frequency: string;
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  targetValue: number | null;
  /** Clauses couvertes par ce seul contrôle (§1.2). */
  coversClauses: string[];
}

export interface ContextSpec {
  sourceKey: string;
  reference: string;
  summary: LocalizedText;
}

/** Constat d'audit ou incident de production à rejouer dans l'historique. */
export interface FindingSpec {
  /** Semaine du projet où le constat est relevé, comptée depuis le lancement. */
  week: number;
  clause: string;
  origin: 'internal_audit' | 'production' | 'stage_1' | 'customer_complaint' | 'supplier';
  severity: 'minor' | 'major' | 'critical';
  title: LocalizedText;
  description: LocalizedText;
  siteCode: string;
  /** Suite donnée : jusqu'où la CAPA est-elle allée à ce jour ? */
  capa:
    | 'none'
    | 'opened'
    | 'root_cause'
    | 'implemented'
    | 'effectiveness_pending'
    | 'closed'
    | 'reopened';
  rootCause?: LocalizedText;
  correctiveAction?: LocalizedText;
  indicator?: LocalizedText;
  baseline?: number;
  current?: number;
}

export interface PhaseSpec {
  key: ProgrammePhaseKey;
  /** Durée en semaines. */
  weeks: number;
  internalEffortDays: number;
  consultingDays: number;
  objective: LocalizedText;
  deliverables: LocalizedText[];
}

export interface CompanySpec {
  tenantId: string;
  name: string;
  industry: LocalizedText;
  driver: LocalizedText;
  timezone: string;
  employeeCount: number;
  capaEffectivenessWaitMonths: number;
  /** Date de lancement du projet, format ISO 8601 (date seule). */
  kickoff: string;
  /** Graine du générateur : rend le jeu de données reproductible. */
  randomSeed: number;
  emailDomain: string;
  sites: SiteSpec[];
  people: PersonSpec[];
  processes: ProcessSpec[];
  controls: ControlSpec[];
  context: ContextSpec[];
  phases: PhaseSpec[];
  findings: FindingSpec[];
  budget: ProgrammeBudget;
  /**
   * Nombre de contrôles de production rejoués par semaine et par site pendant
   * la phase de déploiement. Donne au jeu de données son volume réaliste.
   */
  productionControlsPerWeekPerSite: number;
}
