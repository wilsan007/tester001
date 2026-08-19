import { z } from 'zod';
import { clauseSchema } from './clauses.js';
import { localizedTextSchema, type LocalizedText } from './i18n.js';
import { roleSchema } from './roles.js';
import { stepTypeSchema } from './step-types.js';

/**
 * Structure d'un workflow métier — §3.2 de la spécification.
 * Business workflow structure — §3.2 of the specification.
 *
 * Un workflow est défini par le responsable qualité, versionné, et stocké en base.
 * L'IA ne crée jamais de workflow : elle ne peut que décomposer une étape existante
 * (règle R1). Le schéma ci-dessous est donc la seule source de vérité exécutable.
 *
 * Tout libellé destiné à un humain est bilingue (`{ fr, en }`) : le terrain peut
 * être francophone ou anglophone selon le site, sans dupliquer la définition.
 */

export const evidenceRequirementSchema = z.enum([
  'auto_save',
  'document',
  'photo',
  'approval',
  'signature',
  'value',
  'scan',
  'none',
]);
export type EvidenceRequirement = z.infer<typeof evidenceRequirementSchema>;

/** Règle de validation déclarative, ex. `min_length:50`, `range:2..4`, `regex:^LOT-`. */
export const validationRuleSchema = z
  .string()
  .regex(
    /^(min_length:\d+|max_length:\d+|range:-?\d+(\.\d+)?\.\.-?\d+(\.\d+)?|min:-?\d+(\.\d+)?|max:-?\d+(\.\d+)?|regex:.+|one_of:.+|non_empty)$/,
    'Règle de validation non reconnue / Unknown validation rule',
  );

/**
 * Garde-fou métier. Les seuils numériques proviennent TOUJOURS de la définition
 * du workflow ou de la table `controls` — jamais de l'IA (§5.3).
 */
export const guardrailSchema = z.object({
  id: z.string().min(1),
  /** Expression évaluée par le moteur (sous-ensemble contrôlé, cf. guardrail-engine). */
  condition: z.string().min(1),
  action: z.enum([
    'require_justification',
    'block',
    'block_and_create_nc',
    'warn',
    'require_approval',
    'require_client_authorization',
  ]),
  /** Longueur minimale de justification si `action = require_justification`. */
  minLength: z.number().int().positive().optional(),
  /** Message terrain bilingue affiché lorsque le garde-fou se déclenche. */
  message: localizedTextSchema.optional(),
  /** Sévérité de la NC créée si `action = block_and_create_nc`. */
  ncSeverity: z.enum(['minor', 'major', 'critical']).optional(),
});
export type Guardrail = z.infer<typeof guardrailSchema>;

/** Configuration du guidage IA pour une étape (§3.2 / §5.2). */
export const aiGuidanceConfigSchema = z.object({
  enabled: z.boolean().default(false),
  /** Identifiant d'un prompt template enregistré. L'IA ne peut pas en inventer. */
  promptTemplate: z.string().min(1).optional(),
  /** Sources de contexte autorisées pour le RAG, restreintes au tenant. */
  contextSources: z.array(z.string().min(1)).default([]),
});
export type AiGuidanceConfig = z.infer<typeof aiGuidanceConfigSchema>;

export const stepDefinitionSchema = z.object({
  stepId: z.string().min(1),
  sequence: z.number().int().positive(),
  title: localizedTextSchema,
  instruction: localizedTextSchema.optional(),
  stepType: stepTypeSchema,
  required: z.boolean().default(true),
  /** Codes machine des options pour `choice` / `checkbox` / `knowledge_question`. */
  choices: z.array(z.string().min(1)).optional(),
  /** Libellés bilingues des options, indexés par code. */
  choiceLabels: z.record(z.string(), localizedTextSchema).optional(),
  /** Unité affichée pour `number_input` / `sensor_value`. */
  unit: z.string().optional(),
  /**
   * Code du contrôle opérationnel portant les seuils de cette étape.
   *
   * Le rattachement est déclaré par le responsable qualité, jamais deviné : une
   * preuve doit pointer vers le contrôle qu'elle démontre, y compris lorsque le
   * tenant en possède plusieurs.
   */
  controlCode: z.string().min(1).optional(),
  validationRule: validationRuleSchema.optional(),
  evidenceRequirement: evidenceRequirementSchema.default('none'),
  guardrails: z.array(guardrailSchema).default([]),
  aiGuidance: aiGuidanceConfigSchema.default({ enabled: false, contextSources: [] }),
  /** Rôle habilité à approuver, pour `stepType = approval`. */
  approverRole: roleSchema.optional(),
  /** Interdit à l'exécutant d'approuver sa propre action (§7.4 scénario 5). */
  segregationOfDuties: z.boolean().default(false),
});
export type StepDefinition = z.infer<typeof stepDefinitionSchema>;

export const actionDefinitionSchema = z.object({
  actionId: z.string().min(1),
  title: localizedTextSchema,
  objective: localizedTextSchema,
  assignedRole: roleSchema,
  evidenceRequired: z.array(evidenceRequirementSchema).default([]),
  steps: z.array(stepDefinitionSchema).min(1),
});
export type ActionDefinition = z.infer<typeof actionDefinitionSchema>;

export const workflowDefinitionSchema = z.object({
  id: z.string().regex(/^WF_[A-Z0-9_]+$/, 'Identifiant de workflow attendu au format WF_XXX'),
  name: localizedTextSchema,
  standardClause: clauseSchema,
  version: z.number().int().positive(),
  ownerRole: roleSchema,
  frequency: z.enum([
    'annual',
    'quarterly',
    'monthly',
    'weekly',
    'event_based',
    'continuous',
    'per_batch',
  ]),
  actions: z.array(actionDefinitionSchema).min(1),
});
export type WorkflowDefinition = z.infer<typeof workflowDefinitionSchema>;

/** Instruction d'une étape, vide si le workflow n'en déclare pas. */
export const EMPTY_TEXT: LocalizedText = { fr: '', en: '' };

export function stepInstruction(step: StepDefinition): LocalizedText {
  return step.instruction ?? EMPTY_TEXT;
}

/** Libellé d'une option de choix, avec repli sur le code machine. */
export function choiceLabel(step: StepDefinition, choice: string): LocalizedText {
  return step.choiceLabels?.[choice] ?? { fr: choice, en: choice };
}

export function findAction(
  workflow: WorkflowDefinition,
  actionId: string,
): ActionDefinition | undefined {
  return workflow.actions.find((action) => action.actionId === actionId);
}

export function findStep(
  action: ActionDefinition,
  stepId: string,
): StepDefinition | undefined {
  return action.steps.find((step) => step.stepId === stepId);
}
