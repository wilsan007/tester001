import { describe, expect, it } from 'vitest';
import { DomainError, type StepDefinition } from '@cep/shared';
import { evaluateGuardrails, parseCondition } from '../services/guardrail-engine.js';
import { applyValidationRule, validateStepInput } from '../services/validation.js';

/**
 * Moteur de garde-fous et règles de validation.
 * Guardrail engine and validation rules.
 */

function step(overrides: Partial<StepDefinition> = {}): StepDefinition {
  return {
    stepId: 'ST_TEST_01',
    sequence: 1,
    title: { fr: 'Étape de test', en: 'Test step' },
    instruction: { fr: '', en: '' },
    stepType: 'number_input',
    required: true,
    evidenceRequirement: 'value',
    guardrails: [],
    aiGuidance: { enabled: false, contextSources: [] },
    segregationOfDuties: false,
    ...overrides,
  } as StepDefinition;
}

describe('Analyse des conditions', () => {
  it('analyse les comparaisons numériques et textuelles', () => {
    expect(parseCondition('value > 4')).toEqual({ operand: 'value', operator: '>', literal: 4 });
    expect(parseCondition("value == 'non_pertinent'")).toEqual({
      operand: 'value',
      operator: '==',
      literal: 'non_pertinent',
    });
    expect(parseCondition('score >= 12.5')).toEqual({
      operand: 'score',
      operator: '>=',
      literal: 12.5,
    });
  });

  it('rejette une condition non analysable plutôt que de l’évaluer', () => {
    expect(() => parseCondition('valeur hors limite')).toThrow();
  });
});

describe('Évaluation des garde-fous', () => {
  const temperatureStep = step({
    unit: '°C',
    guardrails: [
      {
        id: 'TEMP_CRITICAL',
        condition: 'value > 4',
        action: 'block_and_create_nc',
        ncSeverity: 'critical',
        message: { fr: 'Arrêt immédiat', en: 'Stop immediately' },
      },
      {
        id: 'TEMP_LOW_WARNING',
        condition: 'value < 2',
        action: 'warn',
        message: { fr: 'Sous la cible', en: 'Below target' },
      },
    ],
  });

  it('ne déclenche rien dans la plage nominale', () => {
    const outcome = evaluateGuardrails(temperatureStep, '3.2');
    expect(outcome.triggered).toEqual([]);
    expect(outcome.blocks).toBe(false);
    expect(outcome.createsNonConformity).toBe(false);
  });

  it('bloque et crée une non-conformité au-dessus du maximum', () => {
    const outcome = evaluateGuardrails(temperatureStep, '7');
    expect(outcome.triggered.map((item) => item.id)).toEqual(['TEMP_CRITICAL']);
    expect(outcome.blocks).toBe(true);
    expect(outcome.createsNonConformity).toBe(true);
  });

  it('avertit sans bloquer sous la cible', () => {
    const outcome = evaluateGuardrails(temperatureStep, '1.5');
    expect(outcome.triggered.map((item) => item.id)).toEqual(['TEMP_LOW_WARNING']);
    expect(outcome.blocks).toBe(false);
  });

  it('exige la justification la plus longue quand plusieurs règles la demandent', () => {
    const outcome = evaluateGuardrails(
      step({
        stepType: 'choice',
        choices: ['non_pertinent'],
        guardrails: [
          { id: 'A', condition: "value == 'non_pertinent'", action: 'require_justification', minLength: 60 },
          { id: 'B', condition: "value == 'non_pertinent'", action: 'require_justification', minLength: 100 },
        ],
      }),
      'non_pertinent',
    );
    expect(outcome.requiredJustificationLength).toBe(100);
  });
});

describe('Règles de validation', () => {
  it('applique min_length sur le texte utile', () => {
    expect(() => applyValidationRule('min_length:10', '   court   ')).toThrow(DomainError);
    expect(() => applyValidationRule('min_length:5', 'suffisamment long')).not.toThrow();
  });

  it('applique une plage numérique', () => {
    expect(() => applyValidationRule('range:2..4', '3')).not.toThrow();
    expect(() => applyValidationRule('range:2..4', '12')).toThrow(DomainError);
    expect(() => applyValidationRule('range:2..4', 'abc')).toThrow(DomainError);
  });

  it('applique une expression régulière de format', () => {
    expect(() => applyValidationRule('regex:^LOT-[0-9]{6}$', 'LOT-240118')).not.toThrow();
    expect(() => applyValidationRule('regex:^LOT-[0-9]{6}$', 'LOT-24')).toThrow(DomainError);
  });
});

describe('Validation d’une soumission d’étape', () => {
  it('exige un fichier pour les types de preuve documentaire', () => {
    expect(() => validateStepInput(step({ stepType: 'photo' }), {})).toThrowError(
      expect.objectContaining({ code: 'ERR_REQUIRED_EVIDENCE_MISSING' }),
    );
    expect(() =>
      validateStepInput(step({ stepType: 'photo' }), { fileId: 'file-1' }),
    ).not.toThrow();
  });

  it('exige une valeur pour les étapes obligatoires à saisie', () => {
    expect(() => validateStepInput(step({ stepType: 'text_input' }), { value: '  ' })).toThrowError(
      expect.objectContaining({ code: 'ERR_REQUIRED_STEP_MISSING' }),
    );
  });

  it('refuse une option hors liste', () => {
    const choiceStep = step({ stepType: 'choice', choices: ['pertinent', 'non_pertinent'] });
    expect(() => validateStepInput(choiceStep, { value: 'peut_etre' })).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_INPUT' }),
    );
    expect(() => validateStepInput(choiceStep, { value: 'pertinent' })).not.toThrow();
  });
});
