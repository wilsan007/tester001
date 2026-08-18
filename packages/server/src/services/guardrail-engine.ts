import type { Guardrail, LocalizedText, StepDefinition } from '@cep/shared';

/**
 * Moteur de garde-fous.
 *
 * Les conditions sont écrites dans un sous-ensemble volontairement minimal :
 *   <opérande> <opérateur> <littéral>
 * où l'opérande désigne la valeur soumise (`value`, `choice`, `score`) et le
 * littéral est un nombre ou une chaîne entre apostrophes.
 *
 * Aucune évaluation dynamique de code n'est utilisée : la condition est parsée,
 * ce qui interdit toute injection depuis une définition de workflow.
 */

const OPERATORS = ['>=', '<=', '==', '!=', '>', '<'] as const;
type Operator = (typeof OPERATORS)[number];

const VALUE_OPERANDS = new Set(['value', 'choice', 'score', 'measure']);

export interface ParsedCondition {
  operand: string;
  operator: Operator;
  literal: string | number;
}

export function parseCondition(condition: string): ParsedCondition {
  const trimmed = condition.trim();
  for (const operator of OPERATORS) {
    const index = trimmed.indexOf(operator);
    if (index <= 0) continue;
    const operand = trimmed.slice(0, index).trim();
    const rawLiteral = trimmed.slice(index + operator.length).trim();
    return { operand, operator, literal: parseLiteral(rawLiteral) };
  }
  throw new Error(`Condition de garde-fou non analysable : « ${condition} »`);
}

function parseLiteral(raw: string): string | number {
  if (
    (raw.startsWith("'") && raw.endsWith("'")) ||
    (raw.startsWith('"') && raw.endsWith('"'))
  ) {
    return raw.slice(1, -1);
  }
  const numeric = Number(raw);
  if (!Number.isNaN(numeric) && raw.length > 0) return numeric;
  return raw;
}

function compare(left: string | number | null, operator: Operator, right: string | number): boolean {
  if (left === null) return false;

  if (typeof right === 'number') {
    const numericLeft = typeof left === 'number' ? left : Number(left);
    if (Number.isNaN(numericLeft)) return false;
    switch (operator) {
      case '>': return numericLeft > right;
      case '<': return numericLeft < right;
      case '>=': return numericLeft >= right;
      case '<=': return numericLeft <= right;
      case '==': return numericLeft === right;
      case '!=': return numericLeft !== right;
    }
  }

  const textLeft = String(left);
  switch (operator) {
    case '==': return textLeft === right;
    case '!=': return textLeft !== right;
    // Les comparaisons d'ordre n'ont pas de sens sur une chaîne : le garde-fou
    // reste inactif plutôt que de bloquer arbitrairement l'employé.
    default: return false;
  }
}

export interface GuardrailEvaluation {
  guardrail: Guardrail;
  triggered: boolean;
}

export interface GuardrailOutcome {
  /** Garde-fous déclenchés, dans l'ordre de déclaration. */
  triggered: Guardrail[];
  /** L'étape doit-elle être bloquée ? */
  blocks: boolean;
  /** Une non-conformité doit-elle être créée automatiquement ? */
  createsNonConformity: boolean;
  /** Une justification est-elle exigée, et de quelle longueur minimale ? */
  requiredJustificationLength: number | null;
  /** Messages terrain bilingues à restituer à l'employé. */
  messages: LocalizedText[];
}

/** Évalue tous les garde-fous d'une étape pour la valeur soumise. */
export function evaluateGuardrails(
  step: StepDefinition,
  submittedValue: string | null,
): GuardrailOutcome {
  const evaluations: GuardrailEvaluation[] = step.guardrails.map((guardrail) => {
    const parsed = parseCondition(guardrail.condition);
    const triggered = VALUE_OPERANDS.has(parsed.operand)
      ? compare(submittedValue, parsed.operator, parsed.literal)
      : false;
    return { guardrail, triggered };
  });

  const triggered = evaluations.filter((item) => item.triggered).map((item) => item.guardrail);

  const requiredJustificationLength = triggered
    .filter((guardrail) => guardrail.action === 'require_justification')
    .reduce<number | null>(
      (max, guardrail) => Math.max(max ?? 0, guardrail.minLength ?? 1),
      null,
    );

  return {
    triggered,
    blocks: triggered.some(
      (guardrail) =>
        guardrail.action === 'block' ||
        guardrail.action === 'block_and_create_nc' ||
        guardrail.action === 'require_client_authorization',
    ),
    createsNonConformity: triggered.some((guardrail) => guardrail.action === 'block_and_create_nc'),
    requiredJustificationLength,
    messages: triggered
      .map((guardrail) => guardrail.message)
      .filter((message): message is LocalizedText => message !== undefined),
  };
}
