import { createHash } from 'node:crypto';
import {
  DomainError,
  type Evidence,
  type EvidenceTrace,
  type EvidenceType,
  computeRetainUntil,
  retentionCategoryForClause,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { WorkflowRegistry } from '../workflows/registry.js';
import type { AuditService } from './audit-service.js';

export interface CaptureEvidenceInput {
  tenantId: string;
  actionId: string;
  stepId: string | null;
  userId: string;
  deviceId?: string | null;
  evidenceType: EvidenceType;
  value?: string | null;
  unit?: string | null;
  fileId?: string | null;
  metadata?: Record<string, unknown>;
  controlId?: string | null;
  requirementId?: string | null;
  processId?: string | null;
  correlationId: string;
  /** Preuve remplacée en cas de correction (versionnement §6.1). */
  supersedesId?: string | null;
}

/**
 * Service de preuves.
 *
 * Implémente §6 : calcul du checksum SHA-256, versionnement par supersession,
 * rattachement de la catégorie de rétention (§6.2) et restitution de la chaîne
 * de traçabilité WHO/WHAT/WHEN/WHERE/WHY (§6.3).
 */
export class EvidenceService {
  constructor(
    private readonly store: Store,
    private readonly audit: AuditService,
    /** Sert à retrouver le libellé bilingue d'une étape dans la chaîne de traçabilité. */
    private readonly registry: WorkflowRegistry,
  ) {}

  /** Empreinte du contenu de la preuve : rend toute altération détectable. */
  private computeChecksum(input: CaptureEvidenceInput, capturedAt: string): string {
    const file = input.fileId ? this.store.files.get(input.fileId) : undefined;
    if (file) return file.checksum;

    const canonical = JSON.stringify({
      actionId: input.actionId,
      stepId: input.stepId,
      value: input.value ?? null,
      unit: input.unit ?? null,
      metadata: input.metadata ?? {},
      userId: input.userId,
      capturedAt,
    });
    return createHash('sha256').update(canonical).digest('hex');
  }

  capture(input: CaptureEvidenceInput): Evidence {
    const action = this.store.findScoped(this.store.actions, input.tenantId, input.actionId);
    if (!action) throw new DomainError('ERR_NOT_FOUND', { actionId: input.actionId });

    const capturedAt = new Date().toISOString();
    const retentionCategory = retentionCategoryForClause(action.clause);

    let version = 1;
    if (input.supersedesId) {
      const previous = this.store.findScoped(this.store.evidence, input.tenantId, input.supersedesId);
      if (!previous) throw new DomainError('ERR_NOT_FOUND', { evidenceId: input.supersedesId });
      previous.status = 'superseded';
      version = previous.version + 1;
    }

    const evidence: Evidence = {
      id: this.store.newId(),
      tenantId: input.tenantId,
      actionId: input.actionId,
      stepId: input.stepId,
      controlId: input.controlId ?? null,
      requirementId:
        input.requirementId ?? this.store.requirementByClause(input.tenantId, action.clause)?.id ?? null,
      processId: input.processId ?? action.processId,
      userId: input.userId,
      deviceId: input.deviceId ?? null,
      evidenceType: input.evidenceType,
      fileId: input.fileId ?? null,
      value: input.value ?? null,
      unit: input.unit ?? null,
      metadata: input.metadata ?? {},
      checksum: this.computeChecksum(input, capturedAt),
      capturedAt,
      submittedAt: capturedAt,
      status: 'pending',
      validatedBy: null,
      validatedAt: null,
      version,
      supersedesId: input.supersedesId ?? null,
      createdAt: capturedAt,
      createdBy: input.userId,
      retentionCategory,
      retainUntil: computeRetainUntil(retentionCategory, capturedAt),
    };

    this.store.evidence.set(evidence.id, evidence);

    this.audit.record({
      tenantId: input.tenantId,
      userId: input.userId,
      correlationId: input.correlationId,
      eventType: 'evidence.captured',
      objectType: 'evidence',
      objectId: evidence.id,
      payload: {
        actionId: evidence.actionId,
        stepId: evidence.stepId,
        evidenceType: evidence.evidenceType,
        checksum: evidence.checksum,
        retentionCategory,
        retainUntil: evidence.retainUntil,
      },
    });

    return evidence;
  }

  get(tenantId: string, evidenceId: string): Evidence {
    const evidence = this.store.findScoped(this.store.evidence, tenantId, evidenceId);
    if (!evidence) throw new DomainError('ERR_NOT_FOUND', { evidenceId });
    return evidence;
  }

  validate(tenantId: string, evidenceId: string, validatorId: string, correlationId: string): Evidence {
    const evidence = this.get(tenantId, evidenceId);
    evidence.status = 'validated';
    evidence.validatedBy = validatorId;
    evidence.validatedAt = new Date().toISOString();
    this.audit.record({
      tenantId,
      userId: validatorId,
      correlationId,
      eventType: 'evidence.validated',
      objectType: 'evidence',
      objectId: evidence.id,
    });
    return evidence;
  }

  /**
   * Suppression logique uniquement (§7.2 : « DELETE … soft delete uniquement »).
   * La preuve reste lisible pour l'auditeur et conserve son checksum.
   */
  softDelete(tenantId: string, evidenceId: string, userId: string, correlationId: string): Evidence {
    const evidence = this.get(tenantId, evidenceId);
    evidence.status = 'superseded';
    this.audit.record({
      tenantId,
      userId,
      correlationId,
      eventType: 'evidence.soft_deleted',
      objectType: 'evidence',
      objectId: evidence.id,
    });
    return evidence;
  }

  /** Chaîne de traçabilité complète d'une preuve — §6.3. */
  trace(tenantId: string, evidenceId: string): EvidenceTrace {
    const evidence = this.get(tenantId, evidenceId);
    const action = this.store.findScoped(this.store.actions, tenantId, evidence.actionId);
    if (!action) throw new DomainError('ERR_NOT_FOUND', { actionId: evidence.actionId });

    const user = this.store.findScoped(this.store.users, tenantId, evidence.userId);
    const site = this.store.sites.get(action.siteId);
    const timezone = site?.timezone ?? this.store.tenants.get(tenantId)?.timezone ?? 'UTC';
    const stepTitle = evidence.stepId
      ? (this.registry.resolveStep(action.workflowId, action.actionDefinitionId, evidence.stepId)
          ?.step.title ?? { fr: evidence.stepId, en: evidence.stepId })
      : null;

    const gps = readGps(evidence.metadata);

    return {
      who: {
        userId: evidence.userId,
        fullName: user?.fullName ?? 'inconnu',
        role: user?.role ?? 'inconnu',
      },
      what: {
        actionId: action.id,
        actionTitle: action.title,
        stepId: evidence.stepId,
        stepTitle,
      },
      when: {
        capturedAtUtc: evidence.capturedAt,
        capturedAtLocal: toLocalIso(evidence.capturedAt, timezone),
        timezone,
      },
      where: {
        deviceId: evidence.deviceId,
        siteId: action.siteId,
        gps,
      },
      why: {
        clause: action.clause,
        requirementId: evidence.requirementId,
        controlId: evidence.controlId,
      },
      whichVersion: {
        workflowVersion: action.workflowVersion,
        evidenceVersion: evidence.version,
      },
      whichObject: {
        processId: evidence.processId,
        siteId: action.siteId,
        departmentId: user?.departmentId ?? null,
      },
      whichEvidence: {
        evidenceId: evidence.id,
        checksum: evidence.checksum,
        fileId: evidence.fileId,
      },
    };
  }
}

function readGps(metadata: Record<string, unknown>): { lat: number; lng: number } | null {
  const gps = metadata['gps'];
  if (!gps || typeof gps !== 'object') return null;
  const { lat, lng } = gps as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  return { lat, lng };
}

function toLocalIso(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: timezone,
      dateStyle: 'short',
      timeStyle: 'medium',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
