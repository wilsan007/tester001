import { createHash } from 'node:crypto';
import {
  DomainError,
  isDeleted,
  isSupervisor,
  retainUntilAfterClosure,
  type Evidence,
  type EvidenceTrace,
  type EvidenceType,
  type UserProfile,
  computeRetainUntil,
  retentionCategoryForClause,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { WorkflowRegistry } from '../workflows/registry.js';
import type { AuditService } from './audit-service.js';

/**
 * Empreinte canonique d'une preuve.
 *
 * Exportée pour que les jeux de données historiques produisent exactement la
 * même empreinte que le service : une preuve rejouée doit être indiscernable
 * d'une preuve capturée.
 */
export function computeEvidenceChecksum(input: {
  actionId: string;
  stepId: string | null;
  value: string | null;
  unit: string | null;
  metadata: Record<string, unknown>;
  userId: string;
  capturedAt: string;
  fileChecksum: string | null;
}): string {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex');
}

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

  /**
   * Empreinte de la preuve : rend toute altération détectable.
   *
   * Le fichier joint et le contexte de capture sont scellés ensemble. Sceller le
   * seul fichier donnerait la même empreinte à deux preuves distinctes partageant
   * une pièce jointe, et laisserait la valeur saisie, l'auteur et l'horodatage
   * hors du scellement.
   */
  private computeChecksum(
    input: CaptureEvidenceInput,
    capturedAt: string,
    fileChecksum: string | null,
  ): string {
    return computeEvidenceChecksum({
      actionId: input.actionId,
      stepId: input.stepId,
      value: input.value ?? null,
      unit: input.unit ?? null,
      metadata: input.metadata ?? {},
      userId: input.userId,
      capturedAt,
      fileChecksum,
    });
  }

  capture(input: CaptureEvidenceInput): Evidence {
    const action = this.store.findScoped(this.store.actions, input.tenantId, input.actionId);
    if (!action) throw new DomainError('ERR_NOT_FOUND', { actionId: input.actionId });

    // Un fichier d'un autre tenant ne peut pas sceller une preuve : la
    // vérification est faite ici, pas déléguée à l'appelant.
    let fileChecksum: string | null = null;
    if (input.fileId) {
      const file = this.store.findScoped(this.store.files, input.tenantId, input.fileId);
      if (!file) throw new DomainError('ERR_NOT_FOUND', { fileId: input.fileId });
      fileChecksum = file.checksum;
    }

    const capturedAt = new Date().toISOString();
    const retentionCategory = retentionCategoryForClause(action.clause);

    let version = 1;
    if (input.supersedesId) {
      const previous = this.store.findScoped(this.store.evidence, input.tenantId, input.supersedesId);
      if (!previous || isDeleted(previous)) {
        throw new DomainError('ERR_NOT_FOUND', { evidenceId: input.supersedesId });
      }
      if (previous.actionId !== input.actionId) {
        throw new DomainError('ERR_INVALID_INPUT', {
          reason: {
            fr: "Une preuve ne peut remplacer qu'une preuve de la même action.",
            en: 'Evidence may only supersede evidence from the same action.',
          },
        });
      }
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
      checksum: this.computeChecksum(input, capturedAt, fileChecksum),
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
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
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

  /** Lecture brute, sans contrôle d'accès : réservée à l'usage interne. */
  private find(tenantId: string, evidenceId: string): Evidence {
    const evidence = this.store.findScoped(this.store.evidence, tenantId, evidenceId);
    // Une preuve supprimée logiquement reste en base pour l'audit, mais n'est
    // plus servie par les lectures métier (§2.4).
    if (!evidence || isDeleted(evidence)) {
      throw new DomainError('ERR_NOT_FOUND', { evidenceId });
    }
    return evidence;
  }

  /**
   * Une preuve n'est lisible que si son action l'est.
   *
   * C'est la transposition applicative de la policy `evidence_access` : sans
   * elle, un employé pourrait lire par identifiant n'importe quelle preuve de
   * son tenant, y compris celles d'un collègue.
   */
  private assertReadable(user: UserProfile, evidence: Evidence): void {
    if (isSupervisor(user.role)) return;
    const action = this.store.findScoped(this.store.actions, user.tenantId, evidence.actionId);
    if (!action || action.assignedTo !== user.id) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { evidenceId: evidence.id });
    }
  }

  /** Lecture d'une preuve pour un utilisateur donné. */
  get(user: UserProfile, evidenceId: string): Evidence {
    const evidence = this.find(user.tenantId, evidenceId);
    this.assertReadable(user, evidence);
    return evidence;
  }

  /** Validation d'une preuve — réservée aux rôles de supervision. */
  validate(user: UserProfile, evidenceId: string, correlationId: string): Evidence {
    if (!isSupervisor(user.role)) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { requiredRole: 'quality_manager' });
    }
    const evidence = this.find(user.tenantId, evidenceId);
    const before = { status: evidence.status, validatedBy: evidence.validatedBy };

    evidence.status = 'validated';
    evidence.validatedBy = user.id;
    evidence.validatedAt = new Date().toISOString();

    this.audit.record({
      tenantId: user.tenantId,
      userId: user.id,
      correlationId,
      eventType: 'evidence.validated',
      objectType: 'evidence',
      objectId: evidence.id,
      entityVersion: evidence.version,
      before,
      after: { status: evidence.status, validatedBy: evidence.validatedBy },
    });
    return evidence;
  }

  /**
   * Suppression logique (§2.4).
   *
   * La preuve reste en base avec son empreinte : l'auditeur voit qu'elle a
   * existé, qui l'a retirée et pourquoi. L'opération est réservée à la
   * supervision et exige un motif — une preuve qualité ne disparaît pas sur un
   * simple clic.
   */
  softDelete(input: {
    user: UserProfile;
    evidenceId: string;
    reason: string;
    correlationId: string;
  }): Evidence {
    if (!isSupervisor(input.user.role)) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { requiredRole: 'quality_manager' });
    }
    if (input.reason.trim().length < 20) {
      throw new DomainError('ERR_INVALID_INPUT', {
        reason: {
          fr: 'La suppression d’une preuve doit être motivée (20 caractères minimum).',
          en: 'Deleting evidence requires a documented reason (20 characters minimum).',
        },
      });
    }

    const evidence = this.find(input.user.tenantId, input.evidenceId);
    const before = { deletedAt: evidence.deletedAt, status: evidence.status };

    evidence.deletedAt = new Date().toISOString();
    evidence.deletedBy = input.user.id;
    evidence.deletionReason = input.reason.trim();

    this.audit.record({
      tenantId: input.user.tenantId,
      userId: input.user.id,
      correlationId: input.correlationId,
      eventType: 'evidence.soft_deleted',
      objectType: 'evidence',
      objectId: evidence.id,
      entityVersion: evidence.version,
      reason: evidence.deletionReason,
      before,
      after: { deletedAt: evidence.deletedAt, deletedBy: evidence.deletedBy },
      payload: { checksum: evidence.checksum },
    });
    return evidence;
  }

  /**
   * Repousse la fin de rétention des preuves d'une action lorsque l'objet
   * parent est clôturé (§6.2 : « 3 ans après clôture »).
   */
  applyClosureRetention(tenantId: string, actionId: string | null, closureIso: string): number {
    if (!actionId) return 0;
    let updated = 0;
    for (const evidence of this.store.evidenceForAction(tenantId, actionId)) {
      const next = retainUntilAfterClosure(
        evidence.retentionCategory as Parameters<typeof retainUntilAfterClosure>[0],
        evidence.retainUntil,
        closureIso,
      );
      if (next !== evidence.retainUntil) {
        evidence.retainUntil = next;
        updated += 1;
      }
    }
    return updated;
  }

  /** Chaîne de traçabilité complète d'une preuve — §6.3. */
  trace(user: UserProfile, evidenceId: string): EvidenceTrace {
    const tenantId = user.tenantId;
    const evidence = this.get(user, evidenceId);
    const action = this.store.findScoped(this.store.actions, tenantId, evidence.actionId);
    if (!action) throw new DomainError('ERR_NOT_FOUND', { actionId: evidence.actionId });

    const author = this.store.findScoped(this.store.users, tenantId, evidence.userId);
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
        fullName: author?.fullName ?? 'inconnu',
        role: author?.role ?? 'inconnu',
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
        requirement: evidence.requirementId
          ? (this.store.findScoped(this.store.requirements, tenantId, evidence.requirementId)
              ?.operationalRequirement ?? null)
          : null,
        controlId: evidence.controlId,
        controlCode: evidence.controlId
          ? (this.store.findScoped(this.store.controls, tenantId, evidence.controlId)?.code ?? null)
          : null,
      },
      whichVersion: {
        workflowVersion: action.workflowVersion,
        evidenceVersion: evidence.version,
      },
      whichObject: {
        processId: evidence.processId,
        siteId: action.siteId,
        departmentId: author?.departmentId ?? null,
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
