import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import {
  type ActionDefinition,
  type StepDefinition,
  type WorkflowDefinition,
  workflowDefinitionSchema,
} from '@cep/shared';

const DEFINITIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'definitions');

/**
 * Clés dont les enfants sont des codes métier et non des noms de champs :
 * leurs libellés sont indexés par le code de l'option, qui ne doit pas être
 * réécrit en camelCase (`non_pertinent` reste `non_pertinent`).
 */
const CODE_KEYED_FIELDS = new Set(['choice_labels']);

/** Convertit récursivement les clés snake_case du YAML en camelCase. */
function camelizeKeys(input: unknown, preserveKeys = false): unknown {
  if (Array.isArray(input)) return input.map((item) => camelizeKeys(item, preserveKeys));
  if (input === null || typeof input !== 'object') return input;

  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const renamed = preserveKeys
      ? key
      : key.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
    output[renamed] = camelizeKeys(value, CODE_KEYED_FIELDS.has(key));
  }
  return output;
}

/**
 * Catalogue des workflows métier publiés.
 *
 * En production, ces définitions vivent dans `workflow_definitions.definition`
 * (JSONB), écrites par le responsable qualité. Les fichiers YAML embarqués
 * constituent le jeu de référence livré avec la plateforme et servent de seed.
 */
export class WorkflowRegistry {
  private readonly byKey = new Map<string, WorkflowDefinition>();

  constructor(workflows: WorkflowDefinition[]) {
    for (const workflow of workflows) {
      this.byKey.set(workflow.id, workflow);
    }
  }

  static fromBundledDefinitions(): WorkflowRegistry {
    const files = readdirSync(DEFINITIONS_DIR).filter((name) => name.endsWith('.yaml'));
    const workflows = files.map((name) => {
      const raw = parseYaml(readFileSync(join(DEFINITIONS_DIR, name), 'utf8'));
      const parsed = workflowDefinitionSchema.safeParse(camelizeKeys(raw));
      if (!parsed.success) {
        throw new Error(
          `Définition de workflow invalide (${name}) : ${JSON.stringify(parsed.error.issues)}`,
        );
      }
      return parsed.data;
    });
    return new WorkflowRegistry(workflows);
  }

  /**
   * Identifiants de prompt templates référencés par les workflows publiés.
   * Sert à vérifier au démarrage qu'aucune référence ne pointe dans le vide.
   */
  listReferencedPromptTemplates(): string[] {
    const referenced = new Set<string>();
    for (const workflow of this.byKey.values()) {
      for (const action of workflow.actions) {
        for (const step of action.steps) {
          if (step.aiGuidance.enabled && step.aiGuidance.promptTemplate) {
            referenced.add(step.aiGuidance.promptTemplate);
          }
        }
      }
    }
    return [...referenced].sort();
  }

  list(): WorkflowDefinition[] {
    return [...this.byKey.values()].sort((a, b) =>
      a.standardClause.localeCompare(b.standardClause, undefined, { numeric: true }),
    );
  }

  get(workflowKey: string): WorkflowDefinition | undefined {
    return this.byKey.get(workflowKey);
  }

  /**
   * Vérifie qu'une action existe réellement dans un workflow publié.
   * Support de la règle R1 : l'IA ne peut guider que ce qui est déclaré ici.
   */
  resolve(
    workflowKey: string,
    actionDefinitionId: string,
  ): { workflow: WorkflowDefinition; action: ActionDefinition } | undefined {
    const workflow = this.byKey.get(workflowKey);
    if (!workflow) return undefined;
    const action = workflow.actions.find((item) => item.actionId === actionDefinitionId);
    if (!action) return undefined;
    return { workflow, action };
  }

  resolveStep(
    workflowKey: string,
    actionDefinitionId: string,
    stepId: string,
  ): { workflow: WorkflowDefinition; action: ActionDefinition; step: StepDefinition } | undefined {
    const resolved = this.resolve(workflowKey, actionDefinitionId);
    if (!resolved) return undefined;
    const step = resolved.action.steps.find((item) => item.stepId === stepId);
    if (!step) return undefined;
    return { ...resolved, step };
  }
}
