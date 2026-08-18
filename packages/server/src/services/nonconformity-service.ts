import {
  DomainError,
  type Capa,
  type LocalizedText,
  type NcSeverity,
  type NonConformity,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { AuditService } from './audit-service.js';

export interface CreateNonConformityInput {
  tenantId: string;
  clause: string;
  title: LocalizedText;
  description: LocalizedText;
  severity: NcSeverity;
  detectedBy: string;
  sourceActionId?: string | null;
  sourceStepId?: string | null;
  autoCreatedByGuardrail?: string | null;
  correlationId: string;
}

/**
 * Non-conformités (clause 8.7) et actions correctives (clause 10.2).
 *
 * Point clé §7.4 scénario 4 : une CAPA ne peut jamais être clôturée sans
 * vérification d'efficacité concluante — le refus porte le code
 * `ERR_EFFECTIVENESS_REQUIRED`.
 */
export class NonConformityService {
  constructor(
    private readonly store: Store,
    private readonly audit: AuditService,
  ) {}

  create(input: CreateNonConformityInput): NonConformity {
    const reference = this.store.nextReference(input.tenantId, 'NC', this.store.nonConformities);
    const now = new Date().toISOString();

    const nonConformity: NonConformity = {
      id: this.store.newId(),
      tenantId: input.tenantId,
      reference,
      clause: input.clause,
      title: input.title,
      description: input.description,
      severity: input.severity,
      status: 'open',
      sourceActionId: input.sourceActionId ?? null,
      sourceStepId: input.sourceStepId ?? null,
      detectedBy: input.detectedBy,
      detectedAt: now,
      autoCreatedByGuardrail: input.autoCreatedByGuardrail ?? null,
      // Une NC critique impose la notification immédiate du responsable qualité
      // (§4.7.1, micro-étape 2).
      qualityManagerNotifiedAt: input.severity === 'critical' ? now : null,
    };

    this.store.nonConformities.set(nonConformity.id, nonConformity);

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.detectedBy,
      correlationId: input.correlationId,
      eventType: input.autoCreatedByGuardrail ? 'nc.auto_created' : 'nc.created',
      objectType: 'nonconformity',
      objectId: nonConformity.id,
      payload: {
        reference,
        severity: input.severity,
        guardrailId: input.autoCreatedByGuardrail ?? null,
        sourceActionId: nonConformity.sourceActionId,
      },
    });

    if (nonConformity.qualityManagerNotifiedAt) {
      this.notifyQualityManagers(nonConformity, input.correlationId);
    }

    return nonConformity;
  }

  private notifyQualityManagers(nonConformity: NonConformity, correlationId: string): void {
    const recipients = this.store
      .usersOfTenant(nonConformity.tenantId)
      .filter((user) => user.role === 'quality_manager')
      .map((user) => user.id);

    this.audit.record({
      tenantId: nonConformity.tenantId,
      userId: null,
      correlationId,
      eventType: 'nc.quality_manager_notified',
      objectType: 'nonconformity',
      objectId: nonConformity.id,
      payload: { recipients, severity: nonConformity.severity },
    });
  }

  list(tenantId: string): NonConformity[] {
    return this.store
      .scoped(this.store.nonConformities, tenantId)
      .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  }

  get(tenantId: string, id: string): NonConformity {
    const nonConformity = this.store.findScoped(this.store.nonConformities, tenantId, id);
    if (!nonConformity) throw new DomainError('ERR_NOT_FOUND', { nonConformityId: id });
    return nonConformity;
  }

  // -------------------------------------------------------------------------
  // CAPA
  // -------------------------------------------------------------------------

  openCapa(input: {
    tenantId: string;
    nonConformityId: string;
    ownerId: string;
    immediateReaction?: string | null;
    correlationId: string;
  }): Capa {
    const nonConformity = this.get(input.tenantId, input.nonConformityId);
    const tenant = this.store.tenants.get(input.tenantId);

    const capa: Capa = {
      id: this.store.newId(),
      tenantId: input.tenantId,
      reference: this.store.nextReference(input.tenantId, 'CAPA', this.store.capas),
      nonConformityId: nonConformity.id,
      severity: nonConformity.severity,
      status: 'root_cause_analysis',
      immediateReaction: input.immediateReaction ?? null,
      rootCause: null,
      rootCauseMethod: null,
      correctiveAction: null,
      ownerId: input.ownerId,
      dueAt: null,
      effectivenessWaitMonths: tenant?.capaEffectivenessWaitMonths ?? 3,
      effectivenessIndicator: null,
      effectivenessBaseline: null,
      effectivenessCurrent: null,
      effectivenessVerifiedAt: null,
      effectivenessVerdict: null,
      closedAt: null,
      createdAt: new Date().toISOString(),
    };

    this.store.capas.set(capa.id, capa);
    nonConformity.status = 'capa_open';

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.ownerId,
      correlationId: input.correlationId,
      eventType: 'capa.opened',
      objectType: 'capa',
      objectId: capa.id,
      payload: { reference: capa.reference, nonConformityId: nonConformity.id },
    });

    return capa;
  }

  getCapa(tenantId: string, id: string): Capa {
    const capa = this.store.findScoped(this.store.capas, tenantId, id);
    if (!capa) throw new DomainError('ERR_NOT_FOUND', { capaId: id });
    return capa;
  }

  listCapas(tenantId: string): Capa[] {
    return this.store
      .scoped(this.store.capas, tenantId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  recordRootCause(input: {
    tenantId: string;
    capaId: string;
    rootCause: string;
    method: string;
    correctiveAction: string;
    userId: string;
    correlationId: string;
  }): Capa {
    const capa = this.getCapa(input.tenantId, input.capaId);
    capa.rootCause = input.rootCause;
    capa.rootCauseMethod = input.method;
    capa.correctiveAction = input.correctiveAction;
    capa.status = 'action_planned';

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.userId,
      correlationId: input.correlationId,
      eventType: 'capa.root_cause_recorded',
      objectType: 'capa',
      objectId: capa.id,
      payload: { method: input.method },
    });
    return capa;
  }

  markImplemented(input: {
    tenantId: string;
    capaId: string;
    userId: string;
    effectivenessIndicator: string;
    effectivenessBaseline: number;
    correlationId: string;
  }): Capa {
    const capa = this.getCapa(input.tenantId, input.capaId);
    capa.status = 'implemented';
    capa.effectivenessIndicator = input.effectivenessIndicator;
    capa.effectivenessBaseline = input.effectivenessBaseline;

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.userId,
      correlationId: input.correlationId,
      eventType: 'capa.implemented',
      objectType: 'capa',
      objectId: capa.id,
      payload: { indicator: input.effectivenessIndicator, baseline: input.effectivenessBaseline },
    });
    return capa;
  }

  /**
   * Vérification d'efficacité (§4.7.1, micro-étape 5).
   * Un verdict `not_effective` rouvre obligatoirement la CAPA.
   */
  recordEffectivenessCheck(input: {
    tenantId: string;
    capaId: string;
    userId: string;
    currentValue: number;
    verdict: 'effective' | 'not_effective';
    correlationId: string;
  }): Capa {
    const capa = this.getCapa(input.tenantId, input.capaId);
    capa.effectivenessCurrent = input.currentValue;
    capa.effectivenessVerdict = input.verdict;
    capa.effectivenessVerifiedAt = new Date().toISOString();
    capa.status = input.verdict === 'effective' ? 'effectiveness_check' : 'reopened';

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.userId,
      correlationId: input.correlationId,
      eventType: 'capa.effectiveness_checked',
      objectType: 'capa',
      objectId: capa.id,
      payload: {
        verdict: input.verdict,
        baseline: capa.effectivenessBaseline,
        current: input.currentValue,
      },
    });
    return capa;
  }

  /** Clôture — refusée tant que l'efficacité n'est pas démontrée. */
  closeCapa(input: {
    tenantId: string;
    capaId: string;
    userId: string;
    correlationId: string;
  }): Capa {
    const capa = this.getCapa(input.tenantId, input.capaId);

    if (!capa.effectivenessVerifiedAt || capa.effectivenessVerdict !== 'effective') {
      // Le refus crée l'action de vérification manquante plutôt que de laisser
      // la CAPA sans suite (§7.4, scénario 4).
      this.audit.record({
        tenantId: input.tenantId,
        userId: input.userId,
        correlationId: input.correlationId,
        eventType: 'capa.closure_refused',
        objectType: 'capa',
        objectId: capa.id,
        payload: {
          reason: 'ERR_EFFECTIVENESS_REQUIRED',
          waitMonths: capa.effectivenessWaitMonths,
        },
      });
      capa.status = 'effectiveness_check';
      throw new DomainError('ERR_EFFECTIVENESS_REQUIRED', {
        capaId: capa.id,
        requiredAction: "Effectiveness Check",
        waitMonths: capa.effectivenessWaitMonths,
      });
    }

    capa.status = 'closed';
    capa.closedAt = new Date().toISOString();

    const nonConformity = this.store.findScoped(
      this.store.nonConformities,
      input.tenantId,
      capa.nonConformityId,
    );
    if (nonConformity) nonConformity.status = 'closed';

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.userId,
      correlationId: input.correlationId,
      eventType: 'capa.closed',
      objectType: 'capa',
      objectId: capa.id,
    });
    return capa;
  }
}
