import {
  DomainError,
  LOCALES,
  STEP_TYPE_CATALOG,
  isDeleted,
  isSupervisor,
  localize,
  type ActionDefinition,
  type ActionInstance,
  type Evidence,
  type StepDefinition,
  type LocalizedText,
  type StepSubmission,
  type UserProfile,
  type WorkflowDefinition,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { WorkflowRegistry } from '../workflows/registry.js';
import type { AuditService } from './audit-service.js';
import type { EvidenceService } from './evidence-service.js';
import type { NonConformityService } from './nonconformity-service.js';
import { evaluateGuardrails } from './guardrail-engine.js';
import { validateStepInput, type StepInput } from './validation.js';

export interface RequestActor {
  user: UserProfile;
  correlationId: string;
  deviceId?: string | null;
}

export interface ActionDetail {
  action: ActionInstance;
  definition: ActionDefinition;
  workflow: WorkflowDefinition;
  submissions: StepSubmission[];
  evidence: Evidence[];
  /** Étapes obligatoires encore non soumises. */
  outstandingStepIds: string[];
}

export interface SubmitStepResult {
  submission: StepSubmission;
  evidence: Evidence;
  triggeredGuardrails: string[];
  guardrailMessages: LocalizedText[];
  blocked: boolean;
  createdNonConformityId: string | null;
  action: ActionInstance;
}

/**
 * Exécution des actions terrain — cœur du produit (§7.2).
 *
 * Toute lecture passe par `loadAction`, qui applique l'isolation multi-tenant et
 * journalise les tentatives d'accès inter-tenant dans `security_alert`.
 */
export class ActionService {
  constructor(
    private readonly store: Store,
    private readonly registry: WorkflowRegistry,
    private readonly audit: AuditService,
    private readonly evidenceService: EvidenceService,
    private readonly ncService: NonConformityService,
  ) {}

  listAssigned(actor: RequestActor): ActionInstance[] {
    const { user } = actor;
    return this.store
      .scoped(this.store.actions, user.tenantId)
      .filter((action) => !isDeleted(action))
      .filter((action) => action.assignedTo === user.id || isSupervisor(user.role))
      .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  }

  /**
   * Charge une action en appliquant l'isolation tenant.
   *
   * Une action existante mais appartenant à un autre tenant produit une alerte
   * de sécurité et une erreur 403 (§7.4, scénario 3) — jamais un 404 silencieux,
   * afin que la tentative soit exploitable en supervision.
   */
  loadAction(actor: RequestActor, actionId: string): ActionInstance {
    const { user } = actor;
    const scoped = this.store.findScoped(this.store.actions, user.tenantId, actionId);
    if (scoped && !isDeleted(scoped)) {
      if (scoped.assignedTo !== user.id && !isSupervisor(user.role)) {
        throw new DomainError('ERR_FORBIDDEN_ROLE', { actionId });
      }
      return scoped;
    }

    const foreign = this.store.peekAnyTenant(this.store.actions, actionId);
    if (foreign) {
      this.audit.recordSecurityAlert({
        alertType: 'cross_tenant_access',
        userId: user.id,
        userTenantId: user.tenantId,
        targetTenantId: foreign.tenantId,
        objectType: 'action',
        objectId: actionId,
        correlationId: actor.correlationId,
        details: { attemptedBy: user.email },
      });
      throw new DomainError('ERR_TENANT_ISOLATION', { actionId });
    }

    throw new DomainError('ERR_NOT_FOUND', { actionId });
  }

  /**
   * Une action soumise ou approuvée est close pour la saisie.
   *
   * Sans cette garde, une preuve pourrait être ajoutée après l'approbation,
   * c'est-à-dire après la décision qu'elle est censée fonder.
   */
  assertOpenForEvidence(action: ActionInstance): void {
    if (action.status === 'submitted' || action.status === 'approved') {
      throw new DomainError('ERR_INVALID_STATE', {
        actionId: action.id,
        status: action.status,
        reason: {
          fr: "L'action est close : aucune preuve ne peut plus y être ajoutée.",
          en: 'The action is closed: no further evidence can be added.',
        },
      });
    }
  }

  detail(actor: RequestActor, actionId: string): ActionDetail {
    const action = this.loadAction(actor, actionId);
    const resolved = this.registry.resolve(action.workflowId, action.actionDefinitionId);
    if (!resolved) throw new DomainError('ERR_NOT_FOUND', { workflowId: action.workflowId });

    const submissions = this.store.submissionsForAction(action.tenantId, action.id);
    const submittedStepIds = new Set(submissions.map((item) => item.stepId));

    return {
      action,
      definition: resolved.action,
      workflow: resolved.workflow,
      submissions,
      evidence: this.store.evidenceForAction(action.tenantId, action.id),
      outstandingStepIds: resolved.action.steps
        .filter((step) => step.required && !submittedStepIds.has(step.stepId))
        .map((step) => step.stepId),
    };
  }

  start(actor: RequestActor, actionId: string): ActionInstance {
    const action = this.loadAction(actor, actionId);
    if (action.status === 'approved') {
      throw new DomainError('ERR_INVALID_STATE', { status: action.status });
    }
    if (action.status === 'assigned') {
      action.status = 'in_progress';
      action.startedAt = new Date().toISOString();
      action.updatedAt = action.startedAt;
    }

    // Preuve par le travail : le démarrage est lui-même une preuve système (§6.4).
    this.evidenceService.capture({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId: null,
      userId: actor.user.id,
      deviceId: actor.deviceId ?? null,
      evidenceType: 'system',
      value: 'action_started',
      metadata: { deviceId: actor.deviceId ?? null },
      correlationId: actor.correlationId,
    });

    this.audit.record({
      tenantId: action.tenantId,
      userId: actor.user.id,
      correlationId: actor.correlationId,
      eventType: 'action.started',
      objectType: 'action',
      objectId: action.id,
    });

    return action;
  }

  private resolveStep(action: ActionInstance, stepId: string): StepDefinition {
    const resolved = this.registry.resolveStep(action.workflowId, action.actionDefinitionId, stepId);
    if (!resolved) throw new DomainError('ERR_NOT_FOUND', { stepId });
    return resolved.step;
  }

  /**
   * Soumission d'une étape : validation, garde-fous, preuve, non-conformité.
   */
  submitStep(
    actor: RequestActor,
    actionId: string,
    stepId: string,
    input: StepInput,
  ): SubmitStepResult {
    const action = this.loadAction(actor, actionId);
    if (action.status === 'submitted' || action.status === 'approved') {
      throw new DomainError('ERR_INVALID_STATE', { status: action.status });
    }

    // Action bloquée : seule l'étape qui a déclenché le garde-fou peut être
    // resoumise, pour corriger la valeur fautive. Poursuivre les autres étapes
    // reviendrait à contourner le blocage plutôt qu'à le traiter.
    if (action.status === 'blocked') {
      const blockingStepIds = this.store
        .submissionsForAction(action.tenantId, action.id)
        .filter((submission) => submission.triggeredGuardrails.length > 0)
        .map((submission) => submission.stepId);

      if (!blockingStepIds.includes(stepId)) {
        throw new DomainError('ERR_GUARDRAIL_VIOLATION', {
          actionId,
          stepId,
          blockedReason: action.blockedReason,
          blockingStepIds,
          reason: {
            fr: "L'action est bloquée : corrigez l'étape en cause ou faites traiter l'exception.",
            en: 'The action is blocked: correct the offending step or have the exception handled.',
          },
        });
      }
    }

    if (action.assignedTo !== actor.user.id) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', {
        reason: {
          fr: "L'action est assignée à un autre employé.",
          en: 'The action is assigned to another employee.',
        },
      });
    }

    const step = this.resolveStep(action, stepId);

    // L'approbation ne passe pas par la soumission ordinaire : elle est soumise
    // à la séparation des rôles et dispose de son propre point d'entrée.
    if (step.stepType === 'approval') {
      throw new DomainError('ERR_INVALID_STATE', {
        stepId,
        reason: {
          fr: "Utilisez le point d'approbation dédié pour cette étape.",
          en: 'Use the dedicated approval endpoint for this step.',
        },
      });
    }

    validateStepInput(step, input);

    const value = input.value ?? null;
    const controlId = this.controlIdForStep(action, step);
    const control = controlId
      ? this.store.findScoped(this.store.controls, action.tenantId, controlId)
      : undefined;

    const outcome = evaluateGuardrails(
      step,
      value,
      control
        ? { min: control.minValue, max: control.maxValue, target: control.targetValue }
        : null,
    );

    // Un garde-fou qui référence une borne non configurée ne protège plus rien :
    // l'écart de paramétrage remonte au responsable qualité.
    for (const gap of outcome.unresolved) {
      this.audit.recordIntegrityAlert({
        tenantId: action.tenantId,
        actionId: action.id,
        stepId,
        guardrailId: gap.guardrailId,
        observedValue: value,
        message: {
          fr: `Le garde-fou « ${gap.guardrailId} » référence ${gap.reference}, non renseigné sur le contrôle de ce site. Il n'a pas pu être évalué.`,
          en: `Guardrail "${gap.guardrailId}" references ${gap.reference}, which is not set on this site's control. It could not be evaluated.`,
        },
      });
    }

    // Un garde-fou exigeant une justification bloque la soumission tant que le
    // texte fourni n'atteint pas la longueur configurée (§4.1.1).
    if (outcome.requiredJustificationLength !== null) {
      const justification = (input.justification ?? '').trim();
      if (justification.length < outcome.requiredJustificationLength) {
        throw new DomainError('ERR_GUARDRAIL_VIOLATION', {
          stepId,
          guardrails: outcome.triggered.map((guardrail) => guardrail.id),
          requiredJustificationLength: outcome.requiredJustificationLength,
          messages: outcome.messages,
        });
      }
    }

    const now = new Date().toISOString();
    const existing = this.store
      .submissionsForAction(action.tenantId, action.id)
      .find((item) => item.stepId === stepId);

    const submission: StepSubmission = {
      id: existing?.id ?? this.store.newId(),
      tenantId: action.tenantId,
      actionId: action.id,
      stepId,
      value,
      unit: step.unit ?? null,
      justification: input.justification ?? null,
      fileId: input.fileId ?? null,
      metadata: input.metadata ?? {},
      submittedBy: actor.user.id,
      submittedAt: now,
      triggeredGuardrails: outcome.triggered.map((guardrail) => guardrail.id),
    };
    this.store.submissions.set(submission.id, submission);

    const descriptor = STEP_TYPE_CATALOG[step.stepType];
    const evidence = this.evidenceService.capture({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId,
      userId: actor.user.id,
      deviceId: actor.deviceId ?? null,
      evidenceType: descriptor.evidenceType,
      value,
      unit: step.unit ?? null,
      fileId: input.fileId ?? null,
      metadata: {
        ...(input.metadata ?? {}),
        stepType: step.stepType,
        validationRule: step.validationRule ?? null,
        triggeredGuardrails: submission.triggeredGuardrails,
        justification: input.justification ?? null,
      },
      controlId,
      correlationId: actor.correlationId,
      supersedesId: existing ? this.latestEvidenceIdForStep(action, stepId) : null,
    });

    let createdNonConformityId: string | null = null;

    for (const guardrail of outcome.triggered) {
      this.audit.recordIntegrityAlert({
        tenantId: action.tenantId,
        actionId: action.id,
        stepId,
        guardrailId: guardrail.id,
        observedValue: value,
        message: guardrail.message ?? { fr: 'Garde-fou déclenché', en: 'Guardrail triggered' },
      });
    }

    if (outcome.createsNonConformity) {
      const guardrail = outcome.triggered.find((item) => item.action === 'block_and_create_nc')!;
      const nonConformity = this.ncService.create({
        tenantId: action.tenantId,
        clause: action.clause,
        title: {
          fr: `${step.title.fr} — valeur hors limite`,
          en: `${step.title.en} — value out of range`,
        },
        description: guardrail.message ?? {
          fr: `Valeur « ${value ?? ''} » hors des limites configurées pour l'étape ${step.title.fr}.`,
          en: `Value "${value ?? ''}" outside the limits configured for step ${step.title.en}.`,
        },
        severity: guardrail.ncSeverity ?? 'major',
        detectedBy: actor.user.id,
        sourceActionId: action.id,
        sourceStepId: stepId,
        autoCreatedByGuardrail: guardrail.id,
        correlationId: actor.correlationId,
      });
      createdNonConformityId = nonConformity.id;
    }

    if (outcome.blocks) {
      action.status = 'blocked';
      action.blockedReason = joinLocalized(outcome.messages, {
        fr: 'Garde-fou déclenché',
        en: 'Guardrail triggered',
      });
    } else if (action.status === 'blocked') {
      // La valeur corrigée ne déclenche plus rien : le blocage tombe de
      // lui-même s'il ne reste aucune autre étape en infraction.
      const stillBlocking = this.store
        .submissionsForAction(action.tenantId, action.id)
        .some(
          (item) =>
            item.stepId !== stepId &&
            item.triggeredGuardrails.length > 0 &&
            this.blocksAction(action, item.stepId, item.triggeredGuardrails),
        );
      if (!stillBlocking) {
        action.status = 'in_progress';
        action.blockedReason = null;
      }
    } else if (action.status === 'assigned') {
      action.status = 'in_progress';
      action.startedAt ??= now;
    }
    action.updatedAt = now;

    this.audit.record({
      tenantId: action.tenantId,
      userId: actor.user.id,
      correlationId: actor.correlationId,
      eventType: 'action.step_submitted',
      objectType: 'action',
      objectId: action.id,
      payload: {
        stepId,
        evidenceId: evidence.id,
        triggeredGuardrails: submission.triggeredGuardrails,
        blocked: outcome.blocks,
      },
    });

    return {
      submission,
      evidence,
      triggeredGuardrails: submission.triggeredGuardrails,
      guardrailMessages: outcome.messages,
      blocked: outcome.blocks,
      createdNonConformityId,
      action,
    };
  }

  private latestEvidenceIdForStep(action: ActionInstance, stepId: string): string | null {
    const candidates = this.store
      .evidenceForAction(action.tenantId, action.id)
      .filter((item) => item.stepId === stepId && item.status !== 'superseded');
    return candidates.at(-1)?.id ?? null;
  }

  /**
   * Rattache l'étape au contrôle qui porte ses seuils.
   *
   * Le rattachement est déclaré dans la définition du workflow (`controlCode`).
   * Le deviner à partir du premier contrôle du tenant produirait des preuves
   * pointant vers le mauvais contrôle dès qu'une organisation en possède
   * plusieurs — une erreur invisible jusqu'à l'audit.
   */
  private controlIdForStep(action: ActionInstance, step: StepDefinition): string | null {
    if (!step.controlCode) return null;

    const control = this.store.controlByCode(action.tenantId, step.controlCode, action.siteId);
    if (control) return control.id;

    // Le contrôle référencé n'est pas configuré chez ce tenant. Bloquer
    // l'employé pour un défaut de paramétrage serait injustifiable : on laisse
    // l'exécution se poursuivre, la preuve reste valide, et l'écart remonte au
    // responsable qualité qui, lui, peut le corriger.
    this.audit.recordIntegrityAlert({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId: step.stepId,
      guardrailId: 'CONFIG_CONTROL_NOT_FOUND',
      observedValue: step.controlCode,
      message: {
        fr: `L'étape référence le contrôle « ${step.controlCode} », non configuré pour ce site. La preuve est conservée mais n'est rattachée à aucun contrôle.`,
        en: `The step references control "${step.controlCode}", which is not configured for this site. The evidence is retained but attached to no control.`,
      },
    });
    return null;
  }

  /** Un garde-fou encore actif sur une étape déjà soumise bloque-t-il l'action ? */
  private blocksAction(
    action: ActionInstance,
    stepId: string,
    triggeredGuardrailIds: string[],
  ): boolean {
    const resolved = this.registry.resolveStep(action.workflowId, action.actionDefinitionId, stepId);
    if (!resolved) return false;
    return resolved.step.guardrails.some(
      (guardrail) =>
        triggeredGuardrailIds.includes(guardrail.id) &&
        (guardrail.action === 'block' ||
          guardrail.action === 'block_and_create_nc' ||
          guardrail.action === 'require_client_authorization'),
    );
  }

  /** Soumission finale de l'action : toutes les étapes obligatoires sont requises. */
  submitAction(actor: RequestActor, actionId: string): ActionInstance {
    const detail = this.detail(actor, actionId);
    const { action } = detail;

    if (action.status === 'blocked') {
      throw new DomainError('ERR_GUARDRAIL_VIOLATION', {
        actionId,
        reason: action.blockedReason,
      });
    }
    if (action.status === 'submitted' || action.status === 'approved') {
      throw new DomainError('ERR_INVALID_STATE', { status: action.status });
    }

    // Les étapes d'approbation sont traitées après la soumission : elles ne
    // bloquent pas la remise du travail par l'exécutant.
    const outstanding = detail.outstandingStepIds.filter((stepId) => {
      const step = detail.definition.steps.find((item) => item.stepId === stepId);
      return step?.stepType !== 'approval';
    });

    if (outstanding.length > 0) {
      throw new DomainError('ERR_REQUIRED_STEP_MISSING', { missingSteps: outstanding });
    }

    const now = new Date().toISOString();
    action.status = 'submitted';
    action.submittedAt = now;
    action.updatedAt = now;

    // Snapshot complet de l'action — preuve par le travail (§6.4).
    this.evidenceService.capture({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId: null,
      userId: actor.user.id,
      deviceId: actor.deviceId ?? null,
      evidenceType: 'system',
      value: 'action_submitted',
      metadata: {
        snapshot: detail.submissions.map((item) => ({
          stepId: item.stepId,
          value: item.value,
          justification: item.justification,
          triggeredGuardrails: item.triggeredGuardrails,
        })),
        workflowVersion: action.workflowVersion,
      },
      correlationId: actor.correlationId,
    });

    this.audit.record({
      tenantId: action.tenantId,
      userId: actor.user.id,
      correlationId: actor.correlationId,
      eventType: 'action.submitted',
      objectType: 'action',
      objectId: action.id,
      payload: { stepCount: detail.submissions.length },
    });

    return action;
  }

  /**
   * Approbation d'une action soumise.
   *
   * Séparation des rôles (§7.4, scénario 5) : lorsque la politique du tenant
   * l'exige et que l'étape le déclare, l'exécutant ne peut pas approuver son
   * propre travail — refus `ERR_SEGREGATION_OF_DUTIES`, l'action reste
   * « submitted ».
   */
  approve(
    actor: RequestActor,
    actionId: string,
    input: { decision: 'approuve' | 'rejete'; comment?: string | null },
  ): ActionInstance {
    const detail = this.detail(actor, actionId);
    const { action } = detail;

    if (action.status !== 'submitted') {
      throw new DomainError('ERR_INVALID_STATE', { status: action.status });
    }

    const approvalStep = detail.definition.steps.find((step) => step.stepType === 'approval');
    const tenant = this.store.tenants.get(action.tenantId);
    const segregationRequired =
      (tenant?.requireSegregationOfDuties ?? true) && (approvalStep?.segregationOfDuties ?? false);

    if (segregationRequired && action.assignedTo === actor.user.id) {
      this.audit.record({
        tenantId: action.tenantId,
        userId: actor.user.id,
        correlationId: actor.correlationId,
        eventType: 'action.approval_refused',
        objectType: 'action',
        objectId: action.id,
        payload: { reason: 'ERR_SEGREGATION_OF_DUTIES' },
      });
      throw new DomainError('ERR_SEGREGATION_OF_DUTIES', { actionId });
    }

    if (approvalStep?.approverRole && actor.user.role !== approvalStep.approverRole) {
      if (!isSupervisor(actor.user.role)) {
        throw new DomainError('ERR_FORBIDDEN_ROLE', {
          requiredRole: approvalStep.approverRole,
        });
      }
    }

    const now = new Date().toISOString();
    action.status = input.decision === 'approuve' ? 'approved' : 'rejected';
    action.approvedAt = input.decision === 'approuve' ? now : null;
    action.approvedBy = input.decision === 'approuve' ? actor.user.id : null;
    action.updatedAt = now;

    if (approvalStep) {
      const submission: StepSubmission = {
        id: this.store.newId(),
        tenantId: action.tenantId,
        actionId: action.id,
        stepId: approvalStep.stepId,
        value: input.decision,
        unit: null,
        justification: input.comment ?? null,
        fileId: null,
        metadata: { approverRole: actor.user.role },
        submittedBy: actor.user.id,
        submittedAt: now,
        triggeredGuardrails: [],
      };
      this.store.submissions.set(submission.id, submission);
    }

    this.evidenceService.capture({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId: approvalStep?.stepId ?? null,
      userId: actor.user.id,
      deviceId: actor.deviceId ?? null,
      evidenceType: 'system',
      value: input.decision,
      metadata: {
        comment: input.comment ?? null,
        approverRole: actor.user.role,
        segregationOfDuties: segregationRequired,
      },
      correlationId: actor.correlationId,
    });

    this.audit.record({
      tenantId: action.tenantId,
      userId: actor.user.id,
      correlationId: actor.correlationId,
      eventType: input.decision === 'approuve' ? 'action.approved' : 'action.rejected',
      objectType: 'action',
      objectId: action.id,
      payload: { comment: input.comment ?? null },
    });

    return action;
  }

  /** Traitement d'exception : lève le blocage après décision documentée. */
  resolveException(
    actor: RequestActor,
    actionId: string,
    input: { resolution: string; nonConformityId?: string | null },
  ): ActionInstance {
    const action = this.loadAction(actor, actionId);
    if (action.status !== 'blocked') {
      throw new DomainError('ERR_INVALID_STATE', { status: action.status });
    }
    if (!isSupervisor(actor.user.role)) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { requiredRole: 'quality_manager' });
    }
    if (input.resolution.trim().length < 30) {
      throw new DomainError('ERR_INVALID_INPUT', {
        reason: {
          fr: "La résolution de l'exception doit être documentée (30 caractères minimum).",
          en: 'The exception resolution must be documented (30 characters minimum).',
        },
      });
    }

    action.status = 'in_progress';
    action.blockedReason = null;
    action.updatedAt = new Date().toISOString();

    this.evidenceService.capture({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId: null,
      userId: actor.user.id,
      evidenceType: 'system',
      value: 'exception_resolved',
      metadata: { resolution: input.resolution, nonConformityId: input.nonConformityId ?? null },
      correlationId: actor.correlationId,
    });

    this.audit.record({
      tenantId: action.tenantId,
      userId: actor.user.id,
      correlationId: actor.correlationId,
      eventType: 'action.exception_resolved',
      objectType: 'action',
      objectId: action.id,
      payload: { resolution: input.resolution },
    });

    return action;
  }
}

/** Concatène des messages bilingues, langue par langue. */
function joinLocalized(messages: LocalizedText[], fallback: LocalizedText): LocalizedText {
  if (messages.length === 0) return fallback;
  const joined = {} as LocalizedText;
  for (const locale of LOCALES) {
    joined[locale] = messages.map((message) => localize(message, locale)).join(' ');
  }
  return joined;
}
