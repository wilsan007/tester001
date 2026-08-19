import { z } from 'zod';
import type { LocalizedText } from './i18n.js';
import { evidenceTypeSchema } from './step-types.js';
import { roleSchema } from './roles.js';

/** Statuts d'une action assignée à un employé. */
export const actionStatusSchema = z.enum([
  'assigned',
  'in_progress',
  'blocked',
  'submitted',
  'approved',
  'rejected',
]);
export const ACTION_STATUSES = actionStatusSchema.options;
export type ActionStatus = z.infer<typeof actionStatusSchema>;

export const evidenceStatusSchema = z.enum(['pending', 'validated', 'rejected', 'superseded']);
export const EVIDENCE_STATUSES = evidenceStatusSchema.options;
export type EvidenceStatus = z.infer<typeof evidenceStatusSchema>;

/**
 * Suppression logique — §2.4 du cahier des charges.
 *
 * Les objets qualité critiques ne sont jamais supprimés physiquement : ils
 * portent la trace de qui les a retirés, quand et pourquoi. Une lecture qui
 * ignore ces champs exposerait des données retirées du système.
 */
export interface SoftDeletable {
  deletedAt: string | null;
  deletedBy: string | null;
  deletionReason: string | null;
}

/** Un objet supprimé logiquement est invisible pour toute lecture métier. */
export function isDeleted(row: SoftDeletable): boolean {
  return row.deletedAt !== null;
}

export interface UserProfile {
  id: string;
  tenantId: string;
  fullName: string;
  email: string;
  role: z.infer<typeof roleSchema>;
  siteId: string;
  departmentId: string | null;
}

/** Instance d'exécution d'une action de workflow, propre à un tenant. */
export interface ActionInstance extends SoftDeletable {
  id: string;
  tenantId: string;
  workflowId: string;
  workflowVersion: number;
  actionDefinitionId: string;
  /** Libellé bilingue repris de la définition du workflow. */
  title: LocalizedText;
  clause: string;
  siteId: string;
  processId: string | null;
  assignedTo: string;
  status: ActionStatus;
  dueAt: string | null;
  startedAt: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  /** Motif du blocage courant (garde-fou déclenché), bilingue. */
  blockedReason: LocalizedText | null;
  createdAt: string;
  updatedAt: string;
}

/** Réponse enregistrée pour une étape. */
export interface StepSubmission {
  id: string;
  tenantId: string;
  actionId: string;
  stepId: string;
  value: string | null;
  unit: string | null;
  justification: string | null;
  fileId: string | null;
  metadata: Record<string, unknown>;
  submittedBy: string;
  submittedAt: string;
  /** Garde-fous déclenchés lors de cette soumission. */
  triggeredGuardrails: string[];
}

/** Preuve — reflet applicatif de la table `evidence` (§6.1). */
export interface Evidence extends SoftDeletable {
  id: string;
  tenantId: string;
  actionId: string;
  stepId: string | null;
  controlId: string | null;
  requirementId: string | null;
  processId: string | null;
  userId: string;
  deviceId: string | null;
  evidenceType: z.infer<typeof evidenceTypeSchema>;
  fileId: string | null;
  value: string | null;
  unit: string | null;
  metadata: Record<string, unknown>;
  checksum: string | null;
  capturedAt: string;
  submittedAt: string | null;
  status: EvidenceStatus;
  validatedBy: string | null;
  validatedAt: string | null;
  version: number;
  supersedesId: string | null;
  createdAt: string;
  createdBy: string;
  /** Catégorie de rétention appliquée (§6.2). */
  retentionCategory: string;
  retainUntil: string;
}

/** Chaîne de traçabilité — §6.3. */
export interface EvidenceTrace {
  who: { userId: string; fullName: string; role: string };
  what: {
    actionId: string;
    actionTitle: LocalizedText;
    stepId: string | null;
    stepTitle: LocalizedText | null;
  };
  when: { capturedAtUtc: string; capturedAtLocal: string; timezone: string };
  where: { deviceId: string | null; siteId: string; gps: { lat: number; lng: number } | null };
  why: {
    clause: string;
    requirementId: string | null;
    /** Reformulation opérationnelle interne de l'exigence couverte. */
    requirement: LocalizedText | null;
    controlId: string | null;
    /** Code du contrôle portant les seuils, lisible par un auditeur. */
    controlCode: string | null;
  };
  whichVersion: { workflowVersion: number; evidenceVersion: number };
  whichObject: { processId: string | null; siteId: string; departmentId: string | null };
  whichEvidence: { evidenceId: string; checksum: string | null; fileId: string | null };
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  occurredAt: string;
  userId: string | null;
  correlationId: string;
  eventType: string;
  objectType: string;
  objectId: string;
  /** Version de l'objet au moment de l'événement (§65). */
  entityVersion: number | null;
  /** État avant / après, pour les événements qui modifient un objet (§65). */
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  /** Motif saisi par l'utilisateur, lorsque l'opération en exige un. */
  reason: string | null;
  payload: Record<string, unknown>;
}

export const ncSeveritySchema = z.enum(['minor', 'major', 'critical']);
export const NC_SEVERITIES = ncSeveritySchema.options;
export type NcSeverity = z.infer<typeof ncSeveritySchema>;

export const NC_STATUSES = ['open', 'contained', 'under_investigation', 'capa_open', 'closed'] as const;
export type NcStatus = (typeof NC_STATUSES)[number];

export interface NonConformity extends SoftDeletable {
  id: string;
  tenantId: string;
  reference: string;
  clause: string;
  title: LocalizedText;
  description: LocalizedText;
  severity: NcSeverity;
  status: NcStatus;
  sourceActionId: string | null;
  sourceStepId: string | null;
  detectedBy: string;
  detectedAt: string;
  /** Renseigné automatiquement lorsqu'un garde-fou crée la NC. */
  autoCreatedByGuardrail: string | null;
  qualityManagerNotifiedAt: string | null;
}

export const CAPA_STATUSES = [
  'draft',
  'root_cause_analysis',
  'action_planned',
  'implemented',
  'effectiveness_check',
  'closed',
  'reopened',
] as const;
export type CapaStatus = (typeof CAPA_STATUSES)[number];

export interface Capa extends SoftDeletable {
  id: string;
  tenantId: string;
  reference: string;
  nonConformityId: string;
  severity: NcSeverity;
  status: CapaStatus;
  immediateReaction: string | null;
  rootCause: string | null;
  rootCauseMethod: string | null;
  correctiveAction: string | null;
  ownerId: string | null;
  dueAt: string | null;
  /** Délai d'attente avant vérification d'efficacité, en mois (configuré par tenant). */
  effectivenessWaitMonths: number;
  /** Date d'implémentation : point de départ du délai d'attente (§23). */
  implementedAt: string | null;
  /** Date à partir de laquelle la vérification d'efficacité est exigible. */
  effectivenessDueAt: string | null;
  effectivenessIndicator: string | null;
  effectivenessBaseline: number | null;
  effectivenessCurrent: number | null;
  effectivenessVerifiedAt: string | null;
  effectivenessVerdict: 'effective' | 'not_effective' | null;
  closedAt: string | null;
  createdAt: string;
}

export interface SecurityAlert {
  id: string;
  occurredAt: string;
  alertType: 'cross_tenant_access' | 'privilege_escalation' | 'integrity_violation';
  userId: string | null;
  userTenantId: string | null;
  targetTenantId: string | null;
  objectType: string;
  objectId: string;
  correlationId: string;
  details: Record<string, unknown>;
}

export interface IntegrityAlert {
  id: string;
  tenantId: string;
  occurredAt: string;
  actionId: string;
  stepId: string | null;
  guardrailId: string;
  observedValue: string | null;
  message: LocalizedText;
}
