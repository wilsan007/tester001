import type { AuditLogEntry, LocalizedText } from '@cep/shared';
import type { Store } from '../db/store.js';

export interface AuditEvent {
  tenantId: string;
  userId: string | null;
  correlationId: string;
  eventType: string;
  objectType: string;
  objectId: string;
  /** Version de l'objet au moment de l'événement (§65). */
  entityVersion?: number | null;
  /** Instantanés avant / après pour les événements qui modifient un objet. */
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  /** Motif saisi par l'utilisateur, lorsque l'opération en exige un. */
  reason?: string | null;
  payload?: Record<string, unknown>;
}

/**
 * Audit trail immuable (règle R5, §6.3).
 *
 * Le journal est append-only : aucune méthode de modification ni de suppression
 * n'est exposée, ce qui reflète les règles `audit_log_no_update` /
 * `audit_log_no_delete` de la migration 0002.
 */
export class AuditService {
  constructor(private readonly store: Store) {}

  record(event: AuditEvent): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: this.store.newId(),
      tenantId: event.tenantId,
      occurredAt: new Date().toISOString(),
      userId: event.userId,
      correlationId: event.correlationId,
      eventType: event.eventType,
      objectType: event.objectType,
      objectId: event.objectId,
      entityVersion: event.entityVersion ?? null,
      before: event.before ?? null,
      after: event.after ?? null,
      reason: event.reason ?? null,
      payload: event.payload ?? {},
    };
    this.store.auditLog.push(entry);
    return entry;
  }

  list(tenantId: string, options: { objectId?: string; limit?: number } = {}): AuditLogEntry[] {
    const limit = options.limit ?? 100;
    return this.store.auditLog
      .filter((entry) => entry.tenantId === tenantId)
      .filter((entry) => (options.objectId ? entry.objectId === options.objectId : true))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, limit);
  }

  /** Journalise une tentative d'accès inter-tenant (§7.4, scénario 3). */
  recordSecurityAlert(input: {
    alertType: 'cross_tenant_access' | 'privilege_escalation' | 'integrity_violation';
    userId: string | null;
    userTenantId: string | null;
    targetTenantId: string | null;
    objectType: string;
    objectId: string;
    correlationId: string;
    details?: Record<string, unknown>;
  }): void {
    this.store.securityAlerts.push({
      id: this.store.newId(),
      occurredAt: new Date().toISOString(),
      alertType: input.alertType,
      userId: input.userId,
      userTenantId: input.userTenantId,
      targetTenantId: input.targetTenantId,
      objectType: input.objectType,
      objectId: input.objectId,
      correlationId: input.correlationId,
      details: input.details ?? {},
    });
  }

  /** Journalise le déclenchement d'un garde-fou (§6.4). */
  recordIntegrityAlert(input: {
    tenantId: string;
    actionId: string;
    stepId: string | null;
    guardrailId: string;
    observedValue: string | null;
    message: LocalizedText;
  }): void {
    this.store.integrityAlerts.push({
      id: this.store.newId(),
      tenantId: input.tenantId,
      occurredAt: new Date().toISOString(),
      actionId: input.actionId,
      stepId: input.stepId,
      guardrailId: input.guardrailId,
      observedValue: input.observedValue,
      message: input.message,
    });
  }
}
