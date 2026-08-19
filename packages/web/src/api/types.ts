import type { Locale } from '@cep/shared';

/**
 * Formes reçues du serveur.
 *
 * Les champs bilingues de l'API (`LocalizedText`) arrivent déjà résolus en
 * chaînes : le serveur applique la langue négociée avant sérialisation.
 */

export type ActionStatus =
  | 'assigned'
  | 'in_progress'
  | 'blocked'
  | 'submitted'
  | 'approved'
  | 'rejected';

export interface SessionUser {
  id: string;
  tenantId: string;
  fullName: string;
  email: string;
  role: string;
  siteId: string;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  user: SessionUser;
}

export interface ActionSummary {
  id: string;
  workflowId: string;
  actionDefinitionId: string;
  title: string;
  clause: string;
  status: ActionStatus;
  dueAt: string | null;
  blockedReason: string | null;
}

export interface StepDefinitionView {
  stepId: string;
  sequence: number;
  title: string;
  instruction: string;
  stepType: string;
  required: boolean;
  choices?: string[];
  choiceLabels?: Record<string, string>;
  unit?: string;
  validationRule?: string;
  evidenceRequirement: string;
  aiGuidance: { enabled: boolean; promptTemplate?: string; contextSources: string[] };
  approverRole?: string;
  segregationOfDuties: boolean;
}

export interface SubmissionView {
  id: string;
  stepId: string;
  value: string | null;
  justification: string | null;
  fileId: string | null;
  submittedAt: string;
  triggeredGuardrails: string[];
}

export interface EvidenceView {
  id: string;
  stepId: string | null;
  evidenceType: string;
  value: string | null;
  checksum: string | null;
  capturedAt: string;
  status: string;
  version: number;
  retentionCategory: string;
  retainUntil: string;
}

export interface ActionDetailResponse {
  action: ActionSummary & { workflowVersion: number; submittedAt: string | null };
  definition: {
    actionId: string;
    title: string;
    objective: string;
    assignedRole: string;
    steps: StepDefinitionView[];
  };
  workflow: { id: string; name: string; standardClause: string; version: number };
  submissions: SubmissionView[];
  evidence: EvidenceView[];
  outstandingStepIds: string[];
}

export interface MicroStepView {
  subStep: number;
  guidance: string;
  example: string;
  commonMistake: string;
  prefillSource: string | null;
  prefillValue: string | null;
  confidence: number;
}

export interface GuidanceResponse {
  guidance: {
    stepId: string;
    locale: Locale;
    title: string;
    instruction: string;
    helpText: string;
    example: string;
    aiConfidence: number;
    sourceReferences: string[];
    microSteps: MicroStepView[];
    status: 'draft' | 'validated';
    degraded: boolean;
    ruleViolations: Array<{ rule: string; detail: string; remediation: string }>;
  };
  microSteps: MicroStepView[];
  sources: string[];
  confidence: number;
  sourceMissing: boolean;
}

export interface SubmitStepResponse {
  submission: SubmissionView;
  evidence: EvidenceView;
  triggeredGuardrails: string[];
  guardrailMessages: string[];
  blocked: boolean;
  createdNonConformityId: string | null;
  action: ActionSummary;
}

export interface EmployeeDashboard {
  assigned: number;
  inProgress: number;
  blocked: number;
  submitted: number;
  overdue: number;
  nextDue: ActionSummary[];
}

export interface QualityDashboard {
  nonConformities: { total: number; open: number; critical: number; autoDetected: number };
  capas: { total: number; awaitingEffectiveness: number; reopened: number; closed: number };
  integrityAlerts: number;
}

export interface AuditReadinessRow {
  clause: string;
  operationalRequirement: string;
  evidenceType: string;
  frequency: string;
  responsibleRole: string;
  /** Workflow publié couvrant la clause, `null` si aucun. */
  workflowId: string | null;
  /** Ligne cadrée par la matrice de l'Annexe A, ou déduite du workflow. */
  source: 'evidence_matrix' | 'workflow';
  actionCount: number;
  approvedCount: number;
  evidenceCount: number;
  status: 'ready' | 'in_progress' | 'not_started' | 'no_workflow';
}

export interface AuditReadinessResponse {
  rows: AuditReadinessRow[];
  readinessRatio: number;
}

export interface WorkflowsResponse {
  workflows: Array<{
    id: string;
    name: string;
    clause: string;
    version: number;
    frequency: string;
    ownerRole: string;
    actionCount: number;
    stepCount: number;
  }>;
  clauseCoverage: Array<{
    clause: string;
    title: string;
    workflowId: string;
    operationalActions: string[];
    implemented: boolean;
  }>;
}

export interface ProgrammeResponse {
  programme: {
    driver: string;
    kickoffDate: string;
    targetCertificationDate: string;
    siteCount: number;
    sampledSiteCount: number;
    employeeCount: number;
    phases: Array<{
      key: string;
      plannedStart: string;
      plannedEnd: string;
      actualEnd: string | null;
      status: 'done' | 'in_progress' | 'planned';
      internalEffortDays: number;
      consultingDays: number;
      objective: string;
      deliverables: string[];
    }>;
    milestones: Array<{
      key: string;
      label: string;
      date: string;
      achieved: boolean;
      detail: string | null;
    }>;
    budget: {
      currency: string;
      consultingDayRate: number;
      consultingDays: number;
      certificationAuditDays: number;
      certificationDayRate: number;
      certificationFixedFees: number;
      internalEffortDays: number;
      internalDayCost: number;
    };
  };
  progress: { completedPhases: number; totalPhases: number; ratio: number };
  cost: { external: number; internal: number; total: number };
  schedule: {
    elapsedDays: number;
    remainingDays: number;
    totalDays: number;
    durationMonths: number;
  };
}
