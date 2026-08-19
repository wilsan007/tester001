import { DomainError, type StepDefinition, STEP_TYPE_CATALOG } from '@cep/shared';

export interface StepInput {
  value?: string | null;
  justification?: string | null;
  fileId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Applique la `validation_rule` déclarée dans la définition du workflow.
 * Les règles sont déclaratives et interprétées ici : aucune évaluation dynamique
 * de code n'est effectuée.
 */
export function applyValidationRule(rule: string, rawValue: string): void {
  const [name, argument = ''] = splitRule(rule);

  switch (name) {
    case 'non_empty': {
      if (rawValue.trim().length === 0) {
        throw new DomainError('ERR_REQUIRED_EVIDENCE_MISSING', { rule });
      }
      return;
    }
    case 'min_length': {
      const min = Number(argument);
      if (rawValue.trim().length < min) {
        throw new DomainError('ERR_INVALID_INPUT', {
          rule,
          reason: `Saisie trop courte : ${rawValue.trim().length} caractère(s) pour un minimum de ${min}.`,
        });
      }
      return;
    }
    case 'max_length': {
      const max = Number(argument);
      if (rawValue.trim().length > max) {
        throw new DomainError('ERR_INVALID_INPUT', {
          rule,
          reason: `Saisie trop longue : maximum ${max} caractères.`,
        });
      }
      return;
    }
    case 'range': {
      const [minRaw, maxRaw] = argument.split('..');
      const numeric = Number(rawValue);
      if (Number.isNaN(numeric)) {
        throw new DomainError('ERR_INVALID_INPUT', { rule, reason: 'Valeur numérique attendue.' });
      }
      const min = Number(minRaw);
      const max = Number(maxRaw);
      if (numeric < min || numeric > max) {
        throw new DomainError('ERR_INVALID_INPUT', {
          rule,
          reason: `Valeur hors plage de saisie admise (${min} à ${max}).`,
        });
      }
      return;
    }
    case 'min':
    case 'max': {
      const bound = Number(argument);
      const numeric = Number(rawValue);
      if (Number.isNaN(numeric)) {
        throw new DomainError('ERR_INVALID_INPUT', { rule, reason: 'Valeur numérique attendue.' });
      }
      if (name === 'min' && numeric < bound) {
        throw new DomainError('ERR_INVALID_INPUT', { rule, reason: `Minimum attendu : ${bound}.` });
      }
      if (name === 'max' && numeric > bound) {
        throw new DomainError('ERR_INVALID_INPUT', { rule, reason: `Maximum attendu : ${bound}.` });
      }
      return;
    }
    case 'regex': {
      if (!new RegExp(argument).test(rawValue)) {
        throw new DomainError('ERR_INVALID_INPUT', {
          rule,
          reason: 'Le format saisi ne correspond pas au format attendu.',
        });
      }
      return;
    }
    case 'one_of': {
      const allowed = argument.split('|');
      if (!allowed.includes(rawValue)) {
        throw new DomainError('ERR_INVALID_INPUT', {
          rule,
          reason: `Valeur attendue parmi : ${allowed.join(', ')}.`,
        });
      }
      return;
    }
    default:
      throw new DomainError('ERR_INVALID_INPUT', { rule, reason: 'Règle de validation inconnue.' });
  }
}

function splitRule(rule: string): [string, string] {
  const separator = rule.indexOf(':');
  if (separator === -1) return [rule, ''];
  return [rule.slice(0, separator), rule.slice(separator + 1)];
}

/**
 * Vérifie qu'une soumission d'étape porte bien la preuve attendue par son type
 * (Annexe B) puis applique la règle de validation du workflow.
 */
export function validateStepInput(step: StepDefinition, input: StepInput): void {
  const descriptor = STEP_TYPE_CATALOG[step.stepType];
  const value = input.value ?? null;
  const hasValue = value !== null && value.trim().length > 0;

  // Une étape facultative reste facultative : n'exiger la pièce jointe que
  // lorsque le workflow déclare l'étape obligatoire.
  if (descriptor.expectsFile && step.required && !input.fileId) {
    throw new DomainError('ERR_REQUIRED_EVIDENCE_MISSING', {
      stepId: step.stepId,
      expected: descriptor.evidenceProduced,
    });
  }

  if (descriptor.expectsValue && step.required && !hasValue) {
    throw new DomainError('ERR_REQUIRED_STEP_MISSING', { stepId: step.stepId });
  }

  if (step.choices && step.choices.length > 0 && hasValue) {
    const submitted = step.stepType === 'checkbox' ? value.split(',').map((item) => item.trim()) : [value];
    const unknown = submitted.filter((item) => !step.choices!.includes(item));
    if (unknown.length > 0) {
      throw new DomainError('ERR_INVALID_INPUT', {
        stepId: step.stepId,
        reason: `Option inconnue : ${unknown.join(', ')}.`,
        allowed: step.choices,
      });
    }
  }

  if (step.validationRule && hasValue) {
    applyValidationRule(step.validationRule, value);
  }
}
