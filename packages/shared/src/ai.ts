import { z } from 'zod';
import type { Locale, LocalizedText } from './i18n.js';

/**
 * Contrat du moteur de décomposition IA — §5 de la spécification.
 * AI decomposition engine contract — §5 of the specification.
 *
 * L'IA est un DÉCOMPOSEUR : elle transforme une étape déjà définie par le
 * responsable qualité en micro-guidage terrain. Elle ne crée jamais de workflow,
 * de procédure, de seuil ou d'exigence (§2.1).
 */

interface AiRule {
  id: string;
  name: LocalizedText;
  description: LocalizedText;
  sanction: LocalizedText;
}

/** Règles non négociables — §2.3. */
export const AI_RULES = {
  R1: {
    id: 'R1',
    name: { fr: 'Pas de création', en: 'No creation' },
    description: {
      fr: "L'IA ne propose jamais un workflow qui n'existe pas dans la base",
      en: 'The AI never proposes a workflow that does not exist in the database',
    },
    sanction: { fr: 'Rejet systématique', en: 'Systematic rejection' },
  },
  R2: {
    id: 'R2',
    name: { fr: 'Pas de seuil inventé', en: 'No invented thresholds' },
    description: {
      fr: "L'IA ne suggère jamais une valeur numérique critique non validée",
      en: 'The AI never suggests an unvalidated critical numeric value',
    },
    sanction: {
      fr: 'Remplacement par « À confirmer par le responsable »',
      en: 'Replaced with "To be confirmed by the manager"',
    },
  },
  R3: {
    id: 'R3',
    name: { fr: 'Source obligatoire', en: 'Mandatory source' },
    description: {
      fr: "Chaque suggestion cite l'objet source (Requirement, Procedure, Control)",
      en: 'Every suggestion cites its source object (Requirement, Procedure, Control)',
    },
    sanction: {
      fr: 'Affichage du badge « Source manquante »',
      en: 'Display of the "Missing source" badge',
    },
  },
  R4: {
    id: 'R4',
    name: { fr: 'Humain dans la boucle', en: 'Human in the loop' },
    description: {
      fr: "Toute décomposition générée par l'IA est en statut brouillon jusqu'à validation",
      en: 'Any AI-generated decomposition stays in draft status until validated',
    },
    sanction: {
      fr: "L'employé ne voit que les étapes validées",
      en: 'The employee only sees validated steps',
    },
  },
  R5: {
    id: 'R5',
    name: { fr: 'Traçabilité', en: 'Traceability' },
    description: {
      fr: "Chaque intervention de l'IA est journalisée (prompt, contexte, réponse)",
      en: 'Every AI interaction is logged (prompt, context, response)',
    },
    sanction: { fr: "Piste d'audit immuable", en: 'Immutable audit trail' },
  },
  R6: {
    id: 'R6',
    name: { fr: 'Repli', en: 'Fallback' },
    description: {
      fr: "Si l'IA est indisponible, l'employé voit les étapes du workflow sans guidage enrichi",
      en: 'If the AI is unavailable, the employee sees the workflow steps without enriched guidance',
    },
    sanction: { fr: 'Dégradation gracieuse', en: 'Graceful degradation' },
  },
} as const satisfies Record<string, AiRule>;

export type AiRuleId = keyof typeof AI_RULES;

/** Texte de substitution imposé par R2 lorsqu'un seuil non validé est détecté. */
export const R2_PLACEHOLDER: LocalizedText = {
  fr: 'À confirmer par le responsable',
  en: 'To be confirmed by the manager',
};

/** Une micro-étape produite par le moteur de décomposition. */
export const microStepSchema = z.object({
  subStep: z.number().int().positive(),
  /** Guidage terrain rédigé pour un employé non qualicien. */
  guidance: z.string().min(1),
  example: z.string().default(''),
  /** Erreur fréquente documentée dans l'historique du tenant. */
  commonMistake: z.string().default(''),
  /** Source du pré-remplissage proposé (champ existant uniquement). */
  prefillSource: z.string().nullable().default(null),
  prefillValue: z.string().nullable().default(null),
  confidence: z.number().min(0).max(1),
});
export type MicroStep = z.infer<typeof microStepSchema>;

/**
 * Sortie normalisée du moteur : `GuidedStep` (§5.1).
 *
 * Le guidage est généré dans la langue demandée : `locale` indique la langue des
 * chaînes portées par cet objet.
 */
export interface GuidedStep {
  stepId: string;
  locale: Locale;
  title: string;
  instruction: string;
  helpText: string;
  example: string;
  expectedInputType: string;
  validationRule: string | null;
  evidenceRequirement: string;
  prefillSource: string | null;
  aiConfidence: number;
  /** Objets sources cités (R3). Vide ⇒ badge « Source manquante ». */
  sourceReferences: string[];
  microSteps: MicroStep[];
  /** Statut de la décomposition (R4). L'employé ne voit que `validated`. */
  status: 'draft' | 'validated';
  /** Mode dégradé actif (R6) : guidage statique issu du workflow uniquement. */
  degraded: boolean;
  /** Violations de règles détectées et corrigées par le garde-fou IA. */
  ruleViolations: AiRuleViolation[];
}

export interface AiRuleViolation {
  rule: AiRuleId;
  detail: LocalizedText;
  remediation: LocalizedText;
}

/** Requête adressée au fournisseur IA, après assemblage du contexte tenant. */
export interface AiGuidanceRequest {
  tenantId: string;
  actionId: string;
  stepId: string;
  /** Langue attendue pour le guidage produit. */
  locale: Locale;
  promptTemplate: string;
  /** Variables résolues à partir des seules données du tenant. */
  variables: Record<string, string>;
  /** Objets sources autorisés à être cités (R3). */
  allowedSources: string[];
  /** Seuils lus depuis la base — l'IA ne peut ni les modifier ni en créer (R2). */
  authoritativeThresholds: Record<string, number>;
}

export interface AiProviderResponse {
  microSteps: MicroStep[];
  sourcesUsed: string[];
  /** Renseigné par le provider pour le log (§5.3). */
  model: string;
  promptTokens: number;
  completionTokens: number;
}

/** Abstraction fournisseur — §7.1 (`ai.abstraction: AIProvider interface`). */
export interface AiProvider {
  readonly name: string;
  generate(request: AiGuidanceRequest, signal: AbortSignal): Promise<AiProviderResponse>;
}

/** Journal `ai_interaction_log` — §5.3. */
export interface AiInteractionLog {
  id: string;
  tenantId: string;
  userId: string;
  actionId: string;
  stepId: string;
  locale: Locale;
  provider: string;
  model: string;
  promptHash: string;
  contextHash: string;
  responseHash: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  degraded: boolean;
  ruleViolations: AiRuleViolation[];
  occurredAt: string;
}
