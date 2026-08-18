import { createHash } from 'node:crypto';
import {
  DomainError,
  STEP_TYPE_CATALOG,
  localize,
  stepInstruction,
  type Locale,
  type LocalizedText,
  type AiInteractionLog,
  type AiProvider,
  type AiProviderResponse,
  type GuidedStep,
  type StepDefinition,
  type UserProfile,
  type WorkflowDefinition,
  type ActionDefinition,
  type ActionInstance,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { WorkflowRegistry } from '../workflows/registry.js';
import { getPromptTemplate } from './prompt-templates.js';
import { enforceRules } from './rule-enforcement.js';
import { TemplateAiProvider } from './providers/template-provider.js';

export interface AiEngineOptions {
  /** SLA du §5.3 : au-delà, l'employé bascule en mode dégradé. */
  timeoutMs?: number;
  /** Fournisseur de repli utilisé lorsque le principal échoue (R6). */
  fallbackProvider?: AiProvider;
}

export interface GuidanceContext {
  actor: UserProfile;
  correlationId: string;
  /** Langue dans laquelle le guidage doit être rédigé. */
  locale: Locale;
}

/**
 * Moteur de décomposition IA — §5 de la spécification.
 *
 * INPUT  : action du workflow métier + contexte tenant + historique
 * PROCESS: récupération du contexte (RAG tenant-scopé) → décomposition →
 *          enrichissement → vérification des règles → génération du guidage
 * OUTPUT : `GuidedStep`
 */
export class AiDecompositionEngine {
  private readonly timeoutMs: number;
  private readonly fallbackProvider: AiProvider;
  /** Décompositions en attente de validation humaine (règle R4). */
  private readonly drafts = new Map<string, GuidedStep>();

  constructor(
    private readonly store: Store,
    private readonly registry: WorkflowRegistry,
    private readonly provider: AiProvider,
    options: AiEngineOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? 5_000;
    this.fallbackProvider = options.fallbackProvider ?? new TemplateAiProvider();
  }

  // La décomposition est propre à une langue : deux brouillons coexistent, un
  // par langue, et chacun est validé indépendamment (R4).
  private draftKey(tenantId: string, actionId: string, stepId: string, locale: Locale): string {
    return `${tenantId}:${actionId}:${stepId}:${locale}`;
  }

  /**
   * Produit le guidage d'une étape.
   *
   * R1 : l'action et l'étape doivent exister dans un workflow publié — sinon la
   * demande est rejetée sans même appeler le fournisseur.
   */
  async guide(
    context: GuidanceContext,
    action: ActionInstance,
    stepId: string,
  ): Promise<GuidedStep> {
    const resolved = this.registry.resolveStep(action.workflowId, action.actionDefinitionId, stepId);
    if (!resolved) {
      throw new DomainError('ERR_NOT_FOUND', {
        stepId,
        rule: 'R1',
        reason: "L'étape demandée n'appartient à aucun workflow publié.",
      });
    }

    const { workflow, action: definition, step } = resolved;
    const locale = context.locale;

    // Guidage désactivé par le responsable qualité : mode standard, pas d'IA.
    if (!step.aiGuidance.enabled || !step.aiGuidance.promptTemplate) {
      return this.degradedGuidance(step, locale, {
        fr: 'Guidage enrichi non activé pour cette étape.',
        en: 'Enriched guidance is not enabled for this step.',
      });
    }

    const template = getPromptTemplate(step.aiGuidance.promptTemplate);
    if (!template) {
      return this.degradedGuidance(step, locale, {
        fr: 'Prompt template introuvable dans le référentiel.',
        en: 'Prompt template not found in the registry.',
      });
    }

    const cached = this.drafts.get(this.draftKey(action.tenantId, action.id, stepId, locale));
    if (cached && cached.status === 'validated') return cached;

    const { variables, allowedSources, thresholds } = this.assembleContext(
      context.actor,
      action,
      workflow,
      definition,
      step,
      locale,
    );

    const request = {
      tenantId: action.tenantId,
      actionId: action.id,
      stepId,
      locale,
      promptTemplate: step.aiGuidance.promptTemplate,
      variables,
      allowedSources,
      authoritativeThresholds: thresholds,
    };

    const startedAt = Date.now();
    let response: AiProviderResponse;
    let providerName = this.provider.name;
    let degraded = false;

    try {
      response = await this.callWithTimeout(this.provider, request);
    } catch {
      // R6 — dégradation gracieuse : le fournisseur de repli n'utilise que des
      // données déjà présentes en base.
      try {
        providerName = this.fallbackProvider.name;
        degraded = true;
        response = await this.callWithTimeout(this.fallbackProvider, request);
      } catch {
        const guidance = this.degradedGuidance(step, locale, {
          fr: 'Guidage enrichi indisponible — mode standard activé.',
          en: 'Enriched guidance unavailable — standard mode enabled.',
        });
        this.logInteraction({
          context,
          action,
          stepId,
          provider: providerName,
          model: 'none',
          request,
          response: null,
          latencyMs: Date.now() - startedAt,
          degraded: true,
          violations: guidance.ruleViolations,
          locale,
        });
        return guidance;
      }
    }

    const enforced = enforceRules({
      microSteps: response.microSteps,
      sourcesUsed: response.sourcesUsed,
      step,
      allowedSources,
      thresholds,
      contextValues: Object.values(variables),
      locale,
    });

    const confidences = enforced.microSteps.map((item) => item.confidence);
    const guidance: GuidedStep = {
      stepId: step.stepId,
      locale,
      title: localize(step.title, locale),
      instruction: localize(stepInstruction(step), locale),
      helpText: enforced.microSteps[0]?.guidance ?? localize(stepInstruction(step), locale),
      example: enforced.microSteps.find((item) => item.example.length > 0)?.example ?? '',
      expectedInputType: step.stepType,
      validationRule: step.validationRule ?? null,
      evidenceRequirement: step.evidenceRequirement,
      prefillSource: enforced.microSteps.find((item) => item.prefillSource)?.prefillSource ?? null,
      aiConfidence:
        confidences.length > 0
          ? Number((confidences.reduce((sum, value) => sum + value, 0) / confidences.length).toFixed(2))
          : 0,
      sourceReferences: enforced.sources,
      microSteps: enforced.microSteps,
      // R4 : seule une décomposition déterministe, dérivée des données validées
      // du tenant, est immédiatement opposable. Toute génération par un modèle
      // reste en brouillon jusqu'à validation par le responsable qualité.
      status: providerName === 'static-template' ? 'validated' : 'draft',
      degraded,
      ruleViolations: enforced.violations,
    };

    this.drafts.set(this.draftKey(action.tenantId, action.id, stepId, locale), guidance);

    this.logInteraction({
      context,
      action,
      stepId,
      provider: providerName,
      model: response.model,
      request,
      response,
      latencyMs: Date.now() - startedAt,
      degraded,
      violations: enforced.violations,
      locale,
    });

    return guidance;
  }

  /**
   * Vue employé (R4) : tant qu'une décomposition est en brouillon, l'employé ne
   * voit que les étapes du workflow, sans guidage enrichi.
   */
  employeeView(guidance: GuidedStep, step: StepDefinition): GuidedStep {
    if (guidance.status === 'validated') return guidance;
    return this.degradedGuidance(step, guidance.locale, {
      fr: 'Décomposition en attente de validation par le responsable qualité.',
      en: 'Decomposition awaiting validation by the quality manager.',
    });
  }

  /** Validation humaine d'une décomposition (R4). */
  validateDraft(tenantId: string, actionId: string, stepId: string, locale: Locale): GuidedStep {
    const key = this.draftKey(tenantId, actionId, stepId, locale);
    const draft = this.drafts.get(key);
    if (!draft) throw new DomainError('ERR_NOT_FOUND', { stepId });
    const validated: GuidedStep = { ...draft, status: 'validated' };
    this.drafts.set(key, validated);
    return validated;
  }

  private async callWithTimeout(
    provider: AiProvider,
    request: Parameters<AiProvider['generate']>[0],
  ): Promise<AiProviderResponse> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await provider.generate(request, controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Guidage minimal : uniquement ce que le workflow déclare déjà (R6). */
  private degradedGuidance(
    step: StepDefinition,
    locale: Locale,
    reason: LocalizedText,
  ): GuidedStep {
    const descriptor = STEP_TYPE_CATALOG[step.stepType];
    return {
      stepId: step.stepId,
      locale,
      title: localize(step.title, locale),
      instruction: localize(stepInstruction(step), locale),
      helpText: localize(reason, locale),
      example: localize(descriptor.example, locale),
      expectedInputType: step.stepType,
      validationRule: step.validationRule ?? null,
      evidenceRequirement: step.evidenceRequirement,
      prefillSource: null,
      aiConfidence: 0,
      sourceReferences: [],
      microSteps: [],
      status: 'validated',
      degraded: true,
      ruleViolations: [],
    };
  }

  /**
   * Assemble le contexte du prompt.
   * Le RAG ne lit que des enregistrements du tenant courant (§5.3), et les
   * seuils proviennent exclusivement de la table `controls`.
   */
  private assembleContext(
    actor: UserProfile,
    action: ActionInstance,
    workflow: WorkflowDefinition,
    definition: ActionDefinition,
    step: StepDefinition,
    locale: Locale,
  ): {
    variables: Record<string, string>;
    allowedSources: string[];
    thresholds: Record<string, number>;
  } {
    const tenant = this.store.tenants.get(action.tenantId);
    const site = this.store.sites.get(action.siteId);
    const allowedSources = step.aiGuidance.contextSources;
    const records = this.store.contextSourcesFor(action.tenantId, allowedSources);

    const unset = locale === 'fr' ? 'non renseigné' : 'not specified';

    const variables: Record<string, string> = {
      user_name: actor.fullName,
      site_name: site?.name ?? unset,
      industry: tenant?.industry ?? unset,
      action_title: localize(definition.title, locale),
      action_objective: localize(definition.objective, locale),
      assigned_role: definition.assignedRole,
      step_title: localize(step.title, locale),
      step_instruction: localize(stepInstruction(step), locale),
      workflow_name: localize(workflow.name, locale),
      clause: workflow.standardClause,
    };

    // Une variable par source : `source_<clé>` agrège les références du tenant.
    for (const source of allowedSources) {
      const matching = records.filter((record) => record.sourceKey === source);
      if (matching.length === 0) continue;
      variables[`source_${source}`] = matching
        .map((record) => `${record.reference} — ${localize(record.summary, locale)}`)
        .join(' ; ');
    }

    // Alias attendus par les templates du §5.2.
    const noNc = locale === 'fr' ? 'aucune NC récente' : 'no recent NC';
    variables['organization_context'] = variables['source_organization_chart'] ?? unset;
    variables['process_list'] = variables['source_process_list'] ?? unset;
    variables['recent_nc_summary'] = variables['source_recent_nc'] ?? noNc;
    variables['recent_nc'] = variables['source_recent_nc'] ?? noNc;
    variables['regulatory_watch'] = variables['source_regulatory_watch'] ?? unset;
    variables['market_data'] = variables['source_market_data'] ?? unset;
    variables['industry_profile'] = variables['source_industry_profile'] ?? unset;
    variables['batch_history'] = variables['source_batch_history'] ?? unset;
    variables['customer_requirements'] = variables['source_customer_requirements'] ?? unset;
    variables['procedures'] = variables['source_procedures'] ?? unset;
    variables['awareness_history'] = variables['source_awareness_history'] ?? unset;
    variables['policy'] = variables['source_policy'] ?? unset;
    variables['production_line'] = site?.name ?? unset;
    variables['frequency'] = workflow.frequency;

    // Seuils : lus depuis `controls`, jamais générés (R2).
    const thresholds: Record<string, number> = {};
    if (allowedSources.includes('control_thresholds')) {
      const control = this.store.scoped(this.store.controls, action.tenantId)[0];
      if (control) {
        variables['control_name'] = localize(control.name, locale);
        // Clés neutres : le libellé affiché est traduit par le fournisseur.
        if (control.minValue !== null) thresholds['min'] = control.minValue;
        if (control.maxValue !== null) thresholds['max'] = control.maxValue;
        if (control.targetValue !== null) thresholds['target'] = control.targetValue;
      }
    }
    variables['expected_parameters'] = Object.entries(thresholds)
      .map(([key, value]) => `${key} = ${value}`)
      .join(', ');
    variables['last_values'] =
      variables['source_batch_history'] ?? (locale === 'fr' ? 'aucun historique' : 'no history');
    variables['control_name'] ??= localize(step.title, locale);

    return { variables, allowedSources, thresholds };
  }

  private logInteraction(input: {
    context: GuidanceContext;
    action: ActionInstance;
    stepId: string;
    provider: string;
    model: string;
    request: unknown;
    response: AiProviderResponse | null;
    latencyMs: number;
    degraded: boolean;
    violations: GuidedStep['ruleViolations'];
    locale: Locale;
  }): void {
    // R5 — traçabilité : on journalise des empreintes, pas le contenu brut, afin
    // de garder le journal exploitable en audit sans dupliquer les données.
    const entry: AiInteractionLog = {
      id: this.store.newId(),
      tenantId: input.action.tenantId,
      userId: input.context.actor.id,
      actionId: input.action.id,
      stepId: input.stepId,
      locale: input.locale,
      provider: input.provider,
      model: input.model,
      promptHash: hash(JSON.stringify(input.request)),
      contextHash: hash(`${input.action.workflowId}:${input.action.workflowVersion}:${input.stepId}`),
      responseHash: hash(JSON.stringify(input.response ?? {})),
      promptTokens: input.response?.promptTokens ?? 0,
      completionTokens: input.response?.completionTokens ?? 0,
      latencyMs: input.latencyMs,
      degraded: input.degraded,
      ruleViolations: input.violations,
      occurredAt: new Date().toISOString(),
    };
    this.store.aiInteractionLog.push(entry);
  }
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
