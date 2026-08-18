import { describe, expect, it } from 'vitest';
import { CLAUSE_WORKFLOW_MAP, LOCALES, isLocalizedText, type LocalizedText } from '@cep/shared';
import { WorkflowRegistry } from '../workflows/registry.js';
import { PROMPT_TEMPLATES } from '../ai/prompt-templates.js';
import { Store } from '../db/store.js';
import { DEMO_TENANT_ID, seedStore } from '../db/seed.js';

/**
 * Catalogue des workflows métier.
 * Business workflow catalogue.
 *
 * Ces tests portent sur les données livrées, pas sur le code : ils garantissent
 * qu'une clause ne peut pas être « couverte » par une définition incomplète.
 */

const registry = WorkflowRegistry.fromBundledDefinitions();
const workflows = registry.list();

function expectBilingual(text: LocalizedText, label: string): void {
  expect(isLocalizedText(text), `${label} doit être bilingue`).toBe(true);
  for (const locale of LOCALES) {
    expect(text[locale].trim().length, `${label} — variante « ${locale} » vide`).toBeGreaterThan(0);
  }
}

describe('Couverture des clauses ISO 9001', () => {
  it('publie un workflow pour chacune des 28 clauses de la table de correspondance', () => {
    const published = new Map(workflows.map((workflow) => [workflow.standardClause, workflow.id]));

    const uncovered = CLAUSE_WORKFLOW_MAP.filter((entry) => !published.has(entry.clause));
    expect(uncovered.map((entry) => entry.clause)).toEqual([]);
    expect(published.size).toBe(CLAUSE_WORKFLOW_MAP.length);
  });

  it('utilise pour chaque clause l’identifiant de workflow annoncé par la table', () => {
    for (const entry of CLAUSE_WORKFLOW_MAP) {
      const workflow = workflows.find((item) => item.standardClause === entry.clause);
      expect(workflow?.id, `clause ${entry.clause}`).toBe(entry.workflowId);
    }
  });

  it('n’expose aucun workflow en double sur une même clause', () => {
    const clauses = workflows.map((workflow) => workflow.standardClause);
    expect(new Set(clauses).size).toBe(clauses.length);
  });
});

describe('Intégrité des définitions', () => {
  it('ne référence que des prompt templates enregistrés', () => {
    const missing = registry
      .listReferencedPromptTemplates()
      .filter((id) => !(id in PROMPT_TEMPLATES));
    expect(missing).toEqual([]);
  });

  it('fournit chaque prompt template dans les deux langues', () => {
    for (const [id, template] of Object.entries(PROMPT_TEMPLATES)) {
      expectBilingual(template.body, `template ${id}`);
      // Le format de sortie JSON est rappelé dans les deux variantes.
      for (const locale of LOCALES) {
        expect(template.body[locale], `template ${id} (${locale})`).toContain('micro_steps');
      }
    }
  });

  it('rédige tout libellé destiné à un humain dans les deux langues', () => {
    for (const workflow of workflows) {
      expectBilingual(workflow.name, `${workflow.id}.name`);

      for (const action of workflow.actions) {
        expectBilingual(action.title, `${workflow.id}/${action.actionId}.title`);
        expectBilingual(action.objective, `${workflow.id}/${action.actionId}.objective`);

        for (const step of action.steps) {
          const label = `${workflow.id}/${step.stepId}`;
          expectBilingual(step.title, `${label}.title`);
          if (step.instruction) expectBilingual(step.instruction, `${label}.instruction`);

          for (const guardrail of step.guardrails) {
            if (guardrail.message) {
              expectBilingual(guardrail.message, `${label}/${guardrail.id}.message`);
            }
          }
        }
      }
    }
  });

  it('traduit chaque option de choix proposée à l’employé', () => {
    for (const workflow of workflows) {
      for (const action of workflow.actions) {
        for (const step of action.steps) {
          if (!step.choices || step.choices.length === 0) continue;
          for (const choice of step.choices) {
            const label = step.choiceLabels?.[choice];
            expect(label, `${workflow.id}/${step.stepId} — option « ${choice} » sans libellé`).toBeDefined();
            expectBilingual(label!, `${workflow.id}/${step.stepId}.${choice}`);
          }
        }
      }
    }
  });

  it('numérote les étapes de façon unique et continue', () => {
    for (const workflow of workflows) {
      for (const action of workflow.actions) {
        const sequences = action.steps.map((step) => step.sequence);
        expect(sequences, `${workflow.id}/${action.actionId}`).toEqual(
          Array.from({ length: sequences.length }, (_, index) => index + 1),
        );

        const stepIds = action.steps.map((step) => step.stepId);
        expect(new Set(stepIds).size, `${workflow.id}/${action.actionId}`).toBe(stepIds.length);
      }
    }
  });

  it('déclare les paramètres exigés par chaque type de garde-fou', () => {
    for (const workflow of workflows) {
      for (const action of workflow.actions) {
        for (const step of action.steps) {
          for (const guardrail of step.guardrails) {
            const label = `${workflow.id}/${step.stepId}/${guardrail.id}`;

            // Un garde-fou sans message laisserait l'employé sans consigne.
            expect(guardrail.message, `${label} sans message`).toBeDefined();

            if (guardrail.action === 'require_justification') {
              expect(guardrail.minLength, `${label} sans longueur minimale`).toBeGreaterThan(0);
            }
            if (guardrail.action === 'block_and_create_nc') {
              expect(guardrail.ncSeverity, `${label} sans sévérité de NC`).toBeDefined();
            }
          }
        }
      }
    }
  });

  it('confie chaque approbation à un rôle habilité, avec séparation des rôles', () => {
    for (const workflow of workflows) {
      for (const action of workflow.actions) {
        for (const step of action.steps) {
          if (step.stepType !== 'approval') continue;
          const label = `${workflow.id}/${step.stepId}`;
          expect(step.approverRole, `${label} sans rôle approbateur`).toBeDefined();
          expect(step.segregationOfDuties, `${label} sans séparation des rôles`).toBe(true);
        }
      }
    }
  });

  it('rattache chaque étape à guidage IA à un template et à des sources', () => {
    for (const workflow of workflows) {
      for (const action of workflow.actions) {
        for (const step of action.steps) {
          if (!step.aiGuidance.enabled) continue;
          const label = `${workflow.id}/${step.stepId}`;
          expect(step.aiGuidance.promptTemplate, `${label} sans template`).toBeDefined();
          // Sans source autorisée, la règle R3 lèverait systématiquement le badge
          // « Source manquante » : le guidage serait inutilisable.
          expect(step.aiGuidance.contextSources.length, `${label} sans source`).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('Contexte disponible pour le guidage', () => {
  const store = seedStore(new Store(), registry);

  it('alimente chaque source de contexte référencée par un workflow', () => {
    const available = new Set(
      store.scoped(store.contextSources, DEMO_TENANT_ID).map((record) => record.sourceKey),
    );

    const referenced = new Set<string>();
    for (const workflow of workflows) {
      for (const action of workflow.actions) {
        for (const step of action.steps) {
          for (const source of step.aiGuidance.contextSources) referenced.add(source);
        }
      }
    }

    // Une source référencée mais vide produirait un guidage sans matière : la
    // règle R3 lèverait alors le badge « Source manquante » sur une étape que le
    // responsable qualité croit pourtant outillée.
    const empty = [...referenced].filter((source) => !available.has(source));
    expect(empty).toEqual([]);
  });

  it('rédige chaque source de contexte dans les deux langues', () => {
    for (const record of store.scoped(store.contextSources, DEMO_TENANT_ID)) {
      expectBilingual(record.summary, `source ${record.sourceKey}/${record.reference}`);
    }
  });

  it('couvre les 28 clauses par une exigence opérationnelle bilingue', () => {
    const requirements = store.scoped(store.requirements, DEMO_TENANT_ID);
    expect(requirements.length).toBe(CLAUSE_WORKFLOW_MAP.length);

    for (const requirement of requirements) {
      expectBilingual(requirement.operationalRequirement, `exigence ${requirement.clause}`);
    }
  });
});
