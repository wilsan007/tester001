import {
  DomainError,
  isDeleted,
  isSupervisor,
  type Capa,
  type CapaStatus,
  type LocalizedText,
  type NcSeverity,
  type NonConformity,
  type UserProfile,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { AuditService } from './audit-service.js';
import type { EvidenceService } from './evidence-service.js';

/**
 * Transitions autorisées du cycle CAPA (§21).
 *
 * Le cycle est linéaire par construction : on ne vérifie pas l'efficacité d'une
 * action qui n'a pas été implémentée, et on ne clôture pas une CAPA dont
 * l'efficacité n'a pas été démontrée. Déclarer les transitions en données rend
 * la règle lisible et testable, plutôt que dispersée dans des `if`.
 */
const CAPA_TRANSITIONS: Record<CapaStatus, readonly CapaStatus[]> = {
  draft: ['root_cause_analysis'],
  root_cause_analysis: ['action_planned'],
  action_planned: ['implemented'],
  implemented: ['effectiveness_check', 'reopened'],
  effectiveness_check: ['closed', 'reopened'],
  reopened: ['action_planned', 'implemented'],
  closed: [],
};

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
    /** Sert à repousser la rétention des preuves à la clôture (§6.2). */
    private readonly evidenceService: EvidenceService,
  ) {}

  /** Les opérations CAPA engagent la conformité : elles sont réservées à la supervision. */
  private assertSupervisor(user: UserProfile): void {
    if (!isSupervisor(user.role)) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { requiredRole: 'quality_manager' });
    }
  }

  /** Refuse une transition qui ne figure pas dans le cycle déclaré. */
  private assertTransition(capa: Capa, next: CapaStatus): void {
    if (!CAPA_TRANSITIONS[capa.status].includes(next)) {
      throw new DomainError('ERR_INVALID_STATE', {
        capaId: capa.id,
        from: capa.status,
        to: next,
        allowed: CAPA_TRANSITIONS[capa.status],
      });
    }
  }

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
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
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
      .filter((nonConformity) => !isDeleted(nonConformity))
      .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  }

  get(tenantId: string, id: string): NonConformity {
    const nonConformity = this.store.findScoped(this.store.nonConformities, tenantId, id);
    if (!nonConformity || isDeleted(nonConformity)) {
      throw new DomainError('ERR_NOT_FOUND', { nonConformityId: id });
    }
    return nonConformity;
  }

  // -------------------------------------------------------------------------
  // CAPA
  // -------------------------------------------------------------------------

  openCapa(input: {
    user: UserProfile;
    nonConformityId: string;
    immediateReaction?: string | null;
    correlationId: string;
  }): Capa {
    this.assertSupervisor(input.user);
    const tenantId = input.user.tenantId;
    const nonConformity = this.get(tenantId, input.nonConformityId);

    // Une non-conformité ne porte qu'une CAPA vivante : en ouvrir une seconde
    // ferait diverger l'analyse de cause racine et la vérification d'efficacité.
    const existing = this.store
      .scoped(this.store.capas, tenantId)
      .find(
        (capa) =>
          !isDeleted(capa) &&
          capa.nonConformityId === nonConformity.id &&
          capa.status !== 'closed',
      );
    if (existing) {
      throw new DomainError('ERR_INVALID_STATE', {
        reason: {
          fr: 'Une action corrective est déjà ouverte pour cette non-conformité.',
          en: 'A corrective action is already open for this nonconformity.',
        },
        capaId: existing.id,
      });
    }

    const tenant = this.store.tenants.get(tenantId);

    const capa: Capa = {
      id: this.store.newId(),
      tenantId,
      reference: this.store.nextReference(tenantId, 'CAPA', this.store.capas),
      nonConformityId: nonConformity.id,
      severity: nonConformity.severity,
      status: 'root_cause_analysis',
      immediateReaction: input.immediateReaction ?? null,
      rootCause: null,
      rootCauseMethod: null,
      correctiveAction: null,
      ownerId: input.user.id,
      dueAt: null,
      effectivenessWaitMonths: tenant?.capaEffectivenessWaitMonths ?? 3,
      implementedAt: null,
      effectivenessDueAt: null,
      effectivenessIndicator: null,
      effectivenessBaseline: null,
      effectivenessCurrent: null,
      effectivenessVerifiedAt: null,
      effectivenessVerdict: null,
      closedAt: null,
      createdAt: new Date().toISOString(),
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
    };

    this.store.capas.set(capa.id, capa);
    nonConformity.status = 'capa_open';

    this.audit.record({
      tenantId,
      userId: input.user.id,
      correlationId: input.correlationId,
      eventType: 'capa.opened',
      objectType: 'capa',
      objectId: capa.id,
      after: { status: capa.status },
      payload: { reference: capa.reference, nonConformityId: nonConformity.id },
    });

    return capa;
  }

  getCapa(tenantId: string, id: string): Capa {
    const capa = this.store.findScoped(this.store.capas, tenantId, id);
    if (!capa || isDeleted(capa)) throw new DomainError('ERR_NOT_FOUND', { capaId: id });
    return capa;
  }

  listCapas(tenantId: string): Capa[] {
    return this.store
      .scoped(this.store.capas, tenantId)
      .filter((capa) => !isDeleted(capa))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  recordRootCause(input: {
    user: UserProfile;
    capaId: string;
    rootCause: string;
    method: string;
    correctiveAction: string;
    correlationId: string;
  }): Capa {
    this.assertSupervisor(input.user);
    const capa = this.getCapa(input.user.tenantId, input.capaId);
    this.assertTransition(capa, 'action_planned');

    const before = { status: capa.status, rootCause: capa.rootCause };
    capa.rootCause = input.rootCause;
    capa.rootCauseMethod = input.method;
    capa.correctiveAction = input.correctiveAction;
    capa.status = 'action_planned';

    this.audit.record({
      tenantId: input.user.tenantId,
      userId: input.user.id,
      correlationId: input.correlationId,
      eventType: 'capa.root_cause_recorded',
      objectType: 'capa',
      objectId: capa.id,
      before,
      after: { status: capa.status, rootCauseMethod: input.method },
      payload: { method: input.method },
    });
    return capa;
  }

  /**
   * Implémentation de l'action corrective.
   *
   * C'est ici que démarre le délai d'attente avant vérification d'efficacité
   * (§23) : mesurer l'effet le jour même de l'implémentation ne démontre rien.
   */
  markImplemented(input: {
    user: UserProfile;
    capaId: string;
    effectivenessIndicator: string;
    effectivenessBaseline: number;
    correlationId: string;
  }): Capa {
    this.assertSupervisor(input.user);
    const capa = this.getCapa(input.user.tenantId, input.capaId);
    this.assertTransition(capa, 'implemented');

    const before = { status: capa.status };
    const now = new Date();
    const due = new Date(now);
    due.setUTCMonth(due.getUTCMonth() + capa.effectivenessWaitMonths);

    capa.status = 'implemented';
    capa.implementedAt = now.toISOString();
    capa.effectivenessDueAt = due.toISOString();
    capa.effectivenessIndicator = input.effectivenessIndicator;
    capa.effectivenessBaseline = input.effectivenessBaseline;

    this.audit.record({
      tenantId: input.user.tenantId,
      userId: input.user.id,
      correlationId: input.correlationId,
      eventType: 'capa.implemented',
      objectType: 'capa',
      objectId: capa.id,
      before,
      after: { status: capa.status, effectivenessDueAt: capa.effectivenessDueAt },
      payload: { indicator: input.effectivenessIndicator, baseline: input.effectivenessBaseline },
    });
    return capa;
  }

  /**
   * Vérification d'efficacité (§4.7.1, micro-étape 5).
   *
   * Un verdict `not_effective` rouvre obligatoirement la CAPA. Une vérification
   * conduite avant la fin du délai d'attente configuré reste possible — le
   * terrain peut avoir une raison valable — mais elle doit être motivée, faute
   * de quoi la mesure ne démontre rien.
   */
  recordEffectivenessCheck(input: {
    user: UserProfile;
    capaId: string;
    currentValue: number;
    verdict: 'effective' | 'not_effective';
    earlyCheckJustification?: string | null;
    correlationId: string;
  }): Capa {
    this.assertSupervisor(input.user);
    const capa = this.getCapa(input.user.tenantId, input.capaId);
    const next = input.verdict === 'effective' ? 'effectiveness_check' : 'reopened';
    this.assertTransition(capa, next);

    const now = new Date().toISOString();
    const tooEarly = capa.effectivenessDueAt !== null && now < capa.effectivenessDueAt;
    if (tooEarly && (input.earlyCheckJustification ?? '').trim().length < 40) {
      throw new DomainError('ERR_INVALID_STATE', {
        capaId: capa.id,
        effectivenessDueAt: capa.effectivenessDueAt,
        waitMonths: capa.effectivenessWaitMonths,
        reason: {
          fr: "Le délai d'attente configuré n'est pas écoulé : une vérification anticipée doit être motivée (40 caractères minimum).",
          en: 'The configured waiting period has not elapsed: an early check must be justified (40 characters minimum).',
        },
      });
    }

    const before = { status: capa.status, verdict: capa.effectivenessVerdict };
    capa.effectivenessCurrent = input.currentValue;
    capa.effectivenessVerdict = input.verdict;
    capa.effectivenessVerifiedAt = now;
    capa.status = next;

    this.audit.record({
      tenantId: input.user.tenantId,
      userId: input.user.id,
      correlationId: input.correlationId,
      eventType: 'capa.effectiveness_checked',
      objectType: 'capa',
      objectId: capa.id,
      reason: tooEarly ? (input.earlyCheckJustification ?? null) : null,
      before,
      after: { status: capa.status, verdict: input.verdict },
      payload: {
        verdict: input.verdict,
        baseline: capa.effectivenessBaseline,
        current: input.currentValue,
        earlyCheck: tooEarly,
      },
    });
    return capa;
  }

  /** Clôture — refusée tant que l'efficacité n'est pas démontrée. */
  closeCapa(input: { user: UserProfile; capaId: string; correlationId: string }): Capa {
    this.assertSupervisor(input.user);
    const tenantId = input.user.tenantId;
    const capa = this.getCapa(tenantId, input.capaId);

    if (!capa.effectivenessVerifiedAt || capa.effectivenessVerdict !== 'effective') {
      // Le refus crée l'action de vérification manquante plutôt que de laisser
      // la CAPA sans suite (§7.4, scénario 4).
      this.audit.record({
        tenantId,
        userId: input.user.id,
        correlationId: input.correlationId,
        eventType: 'capa.closure_refused',
        objectType: 'capa',
        objectId: capa.id,
        payload: {
          reason: 'ERR_EFFECTIVENESS_REQUIRED',
          waitMonths: capa.effectivenessWaitMonths,
          status: capa.status,
        },
      });
      throw new DomainError('ERR_EFFECTIVENESS_REQUIRED', {
        capaId: capa.id,
        requiredAction: 'Effectiveness Check',
        waitMonths: capa.effectivenessWaitMonths,
        effectivenessDueAt: capa.effectivenessDueAt,
      });
    }

    this.assertTransition(capa, 'closed');

    const before = { status: capa.status };
    const closedAt = new Date().toISOString();
    capa.status = 'closed';
    capa.closedAt = closedAt;

    const nonConformity = this.store.findScoped(
      this.store.nonConformities,
      tenantId,
      capa.nonConformityId,
    );
    if (nonConformity) nonConformity.status = 'closed';

    // Les preuves rattachées à la NC source courent à partir de la clôture (§6.2).
    const extended = this.evidenceService.applyClosureRetention(
      tenantId,
      nonConformity?.sourceActionId ?? null,
      closedAt,
    );

    this.audit.record({
      tenantId,
      userId: input.user.id,
      correlationId: input.correlationId,
      eventType: 'capa.closed',
      objectType: 'capa',
      objectId: capa.id,
      before,
      after: { status: capa.status, closedAt },
      payload: { nonConformityId: capa.nonConformityId, evidenceRetentionExtended: extended },
    });
    return capa;
  }
}
