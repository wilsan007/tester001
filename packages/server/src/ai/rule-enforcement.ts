import {
  R2_PLACEHOLDER,
  localize,
  type AiRuleViolation,
  type Locale,
  type MicroStep,
  type StepDefinition,
} from '@cep/shared';

/**
 * Garde-fous appliqués à la sortie du fournisseur IA.
 *
 * Les règles R1 à R6 (§2.3) ne sont jamais confiées au modèle : elles sont
 * vérifiées ici, après génération, et corrigées de façon déterministe.
 */

const NUMBER_PATTERN = /-?\d+(?:[.,]\d+)?/g;

/**
 * Nombres que l'IA a le droit de citer : ceux qui proviennent déjà de la base.
 *
 * Trois origines sont admises, toutes vérifiables : les seuils du contrôle, les
 * valeurs inscrites dans la définition du workflow (règle de validation,
 * conditions de garde-fou, options), et les données du contexte tenant
 * effectivement retrouvées par le RAG. Tout autre nombre est réputé inventé.
 */
export function collectAuthorizedNumbers(
  step: StepDefinition,
  thresholds: Record<string, number>,
  contextValues: string[] = [],
): Set<string> {
  const authorized = new Set<string>();

  for (const value of Object.values(thresholds)) {
    authorized.add(normalizeNumber(String(value)));
  }

  for (const value of contextValues) {
    for (const match of value.match(NUMBER_PATTERN) ?? []) {
      authorized.add(normalizeNumber(match));
    }
  }

  if (step.validationRule) {
    const matches = step.validationRule.match(NUMBER_PATTERN) ?? [];
    for (const match of matches) authorized.add(normalizeNumber(match));
  }

  for (const guardrail of step.guardrails) {
    const matches = guardrail.condition.match(NUMBER_PATTERN) ?? [];
    for (const match of matches) authorized.add(normalizeNumber(match));
    if (guardrail.minLength !== undefined) authorized.add(normalizeNumber(String(guardrail.minLength)));
  }

  for (const choice of step.choices ?? []) {
    const matches = choice.match(NUMBER_PATTERN) ?? [];
    for (const match of matches) authorized.add(normalizeNumber(match));
  }

  return authorized;
}

function normalizeNumber(raw: string): string {
  return String(Number(raw.replace(',', '.')));
}

/**
 * R2 — Pas de seuil inventé.
 * Toute valeur numérique absente de la base est remplacée par le texte de
 * substitution imposé par la spécification.
 */
export function enforceNoInventedThresholds(
  text: string,
  authorized: Set<string>,
  locale: Locale,
): { text: string; replaced: string[] } {
  const replaced: string[] = [];
  const placeholder = localize(R2_PLACEHOLDER, locale);
  const sanitized = text.replace(NUMBER_PATTERN, (match) => {
    if (authorized.has(normalizeNumber(match))) return match;
    replaced.push(match);
    return placeholder;
  });
  return { text: sanitized, replaced };
}

/**
 * R3 — Source obligatoire.
 * Une source citée doit appartenir aux sources autorisées pour l'étape.
 */
export function enforceSourceCitation(
  sourcesUsed: string[],
  allowedSources: string[],
): { sources: string[]; violation: AiRuleViolation | null } {
  const allowed = new Set(allowedSources);
  const kept = sourcesUsed.filter((source) => allowed.has(source));

  if (kept.length === 0) {
    return {
      sources: [],
      violation: {
        rule: 'R3',
        detail:
          sourcesUsed.length === 0
            ? {
                fr: "Aucune source citée par le fournisseur IA.",
                en: 'No source cited by the AI provider.',
              }
            : {
                fr: `Sources hors périmètre ignorées : ${sourcesUsed.join(', ')}.`,
                en: `Out-of-scope sources ignored: ${sourcesUsed.join(', ')}.`,
              },
        remediation: {
          fr: 'Affichage du badge « Source manquante ».',
          en: 'Display of the "Missing source" badge.',
        },
      },
    };
  }

  return { sources: kept, violation: null };
}

/** Applique R2 et R3 à l'ensemble des micro-étapes générées. */
export function enforceRules(input: {
  microSteps: MicroStep[];
  sourcesUsed: string[];
  step: StepDefinition;
  allowedSources: string[];
  thresholds: Record<string, number>;
  /** Valeurs de contexte réellement fournies au fournisseur (RAG tenant). */
  contextValues: string[];
  locale: Locale;
}): { microSteps: MicroStep[]; sources: string[]; violations: AiRuleViolation[] } {
  const authorized = collectAuthorizedNumbers(input.step, input.thresholds, input.contextValues);
  const violations: AiRuleViolation[] = [];
  const replacedValues: string[] = [];

  const microSteps = input.microSteps.map((microStep) => {
    const guidance = enforceNoInventedThresholds(microStep.guidance, authorized, input.locale);
    const example = enforceNoInventedThresholds(microStep.example, authorized, input.locale);
    const commonMistake = enforceNoInventedThresholds(
      microStep.commonMistake,
      authorized,
      input.locale,
    );
    replacedValues.push(...guidance.replaced, ...example.replaced, ...commonMistake.replaced);

    // Un pré-remplissage ne peut provenir que d'un champ existant (§5.3).
    const prefillAllowed =
      microStep.prefillSource !== null && input.allowedSources.includes(microStep.prefillSource);

    return {
      ...microStep,
      guidance: guidance.text,
      example: example.text,
      commonMistake: commonMistake.text,
      prefillSource: prefillAllowed ? microStep.prefillSource : null,
      prefillValue: prefillAllowed ? microStep.prefillValue : null,
    } satisfies MicroStep;
  });

  if (replacedValues.length > 0) {
    const flagged = [...new Set(replacedValues)].join(', ');
    violations.push({
      rule: 'R2',
      detail: {
        fr: `Valeurs numériques non validées détectées : ${flagged}.`,
        en: `Unvalidated numeric values detected: ${flagged}.`,
      },
      remediation: {
        fr: `Remplacement par « ${R2_PLACEHOLDER.fr} ».`,
        en: `Replaced with "${R2_PLACEHOLDER.en}".`,
      },
    });
  }

  const { sources, violation } = enforceSourceCitation(input.sourcesUsed, input.allowedSources);
  if (violation) violations.push(violation);

  return { microSteps, sources, violations };
}
