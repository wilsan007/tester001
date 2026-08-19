import type { LocalizedText } from './i18n.js';

/**
 * Règles de conservation par type de preuve — §6.2 de la spécification.
 * Retention rules per evidence type — §6.2 of the specification.
 *
 * La durée est exprimée en mois pour permettre un calcul déterministe de
 * `retain_until` au moment de la capture de la preuve.
 */

export type RetentionCategory =
  | 'audit_evidence'
  | 'capa_evidence'
  | 'training_evidence'
  | 'operational_control_evidence'
  | 'management_review_evidence'
  | 'measurement_series'
  | 'nc_photo'
  | 'default';

export type EndOfLifeAction = 'archive' | 'secure_delete' | 'aggregate_then_delete' | 'archive_then_delete';

export interface RetentionRule {
  category: RetentionCategory;
  label: LocalizedText;
  minimumMonths: number;
  legalBasis: LocalizedText;
  endOfLifeAction: EndOfLifeAction;
  /** La durée court-elle à partir de la clôture de l'objet parent plutôt que de la capture ? */
  startsAtClosure: boolean;
}

export const RETENTION_RULES: Record<RetentionCategory, RetentionRule> = {
  audit_evidence: {
    category: 'audit_evidence',
    label: { fr: "Preuve d'audit", en: 'Audit evidence' },
    minimumMonths: 36,
    legalBasis: { fr: 'Exigence ISO 9001 — 1 cycle de certification', en: 'ISO 9001 requirement — one certification cycle' },
    endOfLifeAction: 'archive_then_delete',
    startsAtClosure: false,
  },
  capa_evidence: {
    category: 'capa_evidence',
    label: { fr: 'Preuve CAPA', en: 'CAPA evidence' },
    minimumMonths: 36,
    legalBasis: { fr: 'Exigence ISO 9001', en: 'ISO 9001 requirement' },
    endOfLifeAction: 'archive',
    startsAtClosure: true,
  },
  training_evidence: {
    category: 'training_evidence',
    label: { fr: 'Preuve de formation', en: 'Training evidence' },
    minimumMonths: 12,
    legalBasis: { fr: 'Réglementation sectorielle — validité + 1 an', en: 'Sector regulation — validity + 1 year' },
    endOfLifeAction: 'archive',
    startsAtClosure: true,
  },
  operational_control_evidence: {
    category: 'operational_control_evidence',
    label: { fr: 'Preuve de contrôle opérationnel', en: 'Operational control evidence' },
    minimumMonths: 24,
    legalBasis: { fr: 'Politique interne', en: 'Internal policy' },
    endOfLifeAction: 'secure_delete',
    startsAtClosure: false,
  },
  management_review_evidence: {
    category: 'management_review_evidence',
    label: { fr: 'Preuve de revue de direction', en: 'Management review evidence' },
    minimumMonths: 36,
    legalBasis: { fr: 'Exigence ISO 9001', en: 'ISO 9001 requirement' },
    endOfLifeAction: 'archive',
    startsAtClosure: false,
  },
  measurement_series: {
    category: 'measurement_series',
    label: { fr: 'Données de mesure (série)', en: 'Measurement series data' },
    minimumMonths: 12,
    legalBasis: { fr: 'Politique interne', en: 'Internal policy' },
    endOfLifeAction: 'aggregate_then_delete',
    startsAtClosure: false,
  },
  nc_photo: {
    category: 'nc_photo',
    label: { fr: 'Photo de non-conformité', en: 'Nonconformity photo' },
    minimumMonths: 36,
    legalBasis: { fr: 'Exigence ISO 9001 — après clôture CAPA', en: 'ISO 9001 requirement — after CAPA closure' },
    endOfLifeAction: 'archive',
    startsAtClosure: true,
  },
  default: {
    category: 'default',
    label: { fr: 'Preuve générique', en: 'Generic evidence' },
    minimumMonths: 36,
    legalBasis: { fr: 'Politique interne par défaut', en: 'Default internal policy' },
    endOfLifeAction: 'archive',
    startsAtClosure: false,
  },
};

/** Associe une clause ISO à la catégorie de rétention par défaut de ses preuves. */
const CLAUSE_RETENTION: Record<string, RetentionCategory> = {
  '7.2': 'training_evidence',
  '7.3': 'training_evidence',
  '8.1': 'operational_control_evidence',
  '8.5': 'operational_control_evidence',
  '8.6': 'operational_control_evidence',
  '8.7': 'nc_photo',
  '9.1': 'measurement_series',
  '9.2': 'audit_evidence',
  '9.3': 'management_review_evidence',
  '10.2': 'capa_evidence',
};

export function retentionCategoryForClause(clause: string): RetentionCategory {
  return CLAUSE_RETENTION[clause] ?? 'default';
}

/** Calcule la date de fin de rétention à partir d'une date de départ ISO 8601. */
export function computeRetainUntil(category: RetentionCategory, startIso: string): string {
  const rule = RETENTION_RULES[category];
  const start = new Date(startIso);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + rule.minimumMonths);
  return end.toISOString();
}

/**
 * Recalcule la fin de rétention lorsque l'objet parent est clôturé.
 *
 * Plusieurs catégories courent « après clôture » (§6.2) : une preuve CAPA se
 * conserve trois ans après la clôture de la CAPA, pas après sa capture. Tant que
 * la clôture n'a pas eu lieu, la date calculée à la capture sert de plancher ;
 * la clôture ne peut que repousser l'échéance, jamais la rapprocher.
 */
export function retainUntilAfterClosure(
  category: RetentionCategory,
  currentRetainUntil: string,
  closureIso: string,
): string {
  if (!RETENTION_RULES[category].startsAtClosure) return currentRetainUntil;
  const fromClosure = computeRetainUntil(category, closureIso);
  return fromClosure > currentRetainUntil ? fromClosure : currentRetainUntil;
}
