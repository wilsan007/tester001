import { randomUUID } from 'node:crypto';
import {
  CLAUSE_WORKFLOW_MAP,
  computeRetainUntil,
  retentionCategoryForClause,
  type ActionInstance,
  type Capa,
  type Evidence,
  type ImplementationProgramme,
  type NonConformity,
  type ProgrammeMilestone,
  type ProgrammePhase,
  type ProgrammePhaseKey,
  type StepDefinition,
  type StepSubmission,
  type UserProfile,
  type WorkflowDefinition,
} from '@cep/shared';
import type { Store, Control, Process, StoredFile } from '../store.js';
import type { WorkflowRegistry } from '../../workflows/registry.js';
import { computeEvidenceChecksum } from '../../services/evidence-service.js';
import { textAnswerFor } from './answers.js';
import type { CompanySpec, SiteSpec } from './types.js';

/**
 * Générateur de parcours de première certification.
 *
 * Il rejoue un projet complet : le système se construit clause par clause au
 * rythme des phases, les actions produisent leurs preuves aux dates où elles ont
 * réellement été exécutées, et les écarts constatés donnent lieu à des actions
 * correctives à des stades d'avancement différents.
 *
 * Le jeu de données est déterministe : la même graine produit exactement le même
 * historique, ce qui permet de l'asservir par des tests.
 */

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;

function addDays(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * DAY).toISOString();
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Ordre de construction du système.
 *
 * Une organisation ne traite pas les 28 clauses en parallèle : elle pose son
 * contexte et sa gouvernance, puis construit ses processus support, déploie la
 * maîtrise opérationnelle, et n'audite qu'un système déjà vivant.
 */
const CLAUSE_PHASE: Record<string, ProgrammePhaseKey> = {
  '4.1': 'documentation', '4.2': 'documentation', '4.3': 'documentation', '4.4': 'documentation',
  '5.2': 'documentation', '5.3': 'documentation',
  '6.1': 'documentation', '6.2': 'documentation', '6.3': 'documentation',
  '7.1': 'documentation', '7.4': 'documentation', '7.5': 'documentation',
  '5.1': 'deployment', '7.2': 'deployment', '7.3': 'deployment',
  '8.1': 'deployment', '8.2': 'deployment', '8.3': 'deployment', '8.4': 'deployment',
  '8.5': 'deployment', '8.6': 'deployment', '8.7': 'deployment',
  '9.1': 'internal_audit', '9.2': 'internal_audit',
  '9.3': 'management_review', '10.1': 'management_review', '10.3': 'management_review',
  '10.2': 'deployment',
};

export interface ScenarioResult {
  tenantId: string;
  programme: ImplementationProgramme;
  actionCount: number;
  evidenceCount: number;
  nonConformityCount: number;
  capaCount: number;
}

export function buildCompany(
  store: Store,
  registry: WorkflowRegistry,
  spec: CompanySpec,
  now: Date,
): ScenarioResult {
  const random = createRandom(spec.randomSeed);

  // ------------------------------------------------------------ organisation
  store.tenants.set(spec.tenantId, {
    id: spec.tenantId,
    name: spec.name,
    industry: spec.industry.fr,
    timezone: spec.timezone,
    requireSegregationOfDuties: true,
    capaEffectivenessWaitMonths: spec.capaEffectivenessWaitMonths,
  });

  const siteIds = new Map<string, string>();
  for (const site of spec.sites) {
    const id = randomUUID();
    siteIds.set(site.code, id);
    store.sites.set(id, {
      id,
      tenantId: spec.tenantId,
      name: site.name,
      timezone: spec.timezone,
    });
  }

  const usersByRole = new Map<string, UserProfile[]>();
  const usersBySiteRole = new Map<string, UserProfile>();
  for (const person of spec.people) {
    const profile: UserProfile = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      fullName: person.fullName,
      email: `${slug(person.fullName)}@${spec.emailDomain}`,
      role: person.role,
      siteId: siteIds.get(person.siteCode)!,
      departmentId: null,
    };
    store.users.set(profile.id, profile);
    usersByRole.set(person.role, [...(usersByRole.get(person.role) ?? []), profile]);
    const key = `${person.siteCode}:${person.role}`;
    if (!usersBySiteRole.has(key)) usersBySiteRole.set(key, profile);
  }

  // ------------------------------------------------- référentiel opérationnel
  const processIds = new Map<string, string>();
  for (const process of spec.processes) {
    const record: Process = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      code: process.code,
      name: process.name,
    };
    store.processes.set(record.id, record);
    processIds.set(process.code, record.id);
  }

  const requirementIds = new Map<string, string>();
  for (const entry of CLAUSE_WORKFLOW_MAP) {
    const id = randomUUID();
    requirementIds.set(entry.clause, id);
    store.requirements.set(id, {
      id,
      tenantId: spec.tenantId,
      standard: 'ISO9001',
      clause: entry.clause,
      operationalRequirement: {
        fr: `${entry.title.fr} — ${entry.operationalActions.map((a) => a.fr).join(', ')}`,
        en: `${entry.title.en} — ${entry.operationalActions.map((a) => a.en).join(', ')}`,
      },
    });
  }

  const controlsBySite = new Map<string, Control>();
  for (const control of spec.controls) {
    const record: Control = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      code: control.code,
      name: control.name,
      siteId: control.siteCode ? (siteIds.get(control.siteCode) ?? null) : null,
      processId: control.processCode ? (processIds.get(control.processCode) ?? null) : null,
      frequency: control.frequency,
      targetValue: control.targetValue,
      minValue: control.minValue,
      maxValue: control.maxValue,
      unit: control.unit,
      // Un seul contrôle couvre plusieurs exigences (§1.2) : la couverture est
      // tracée sans dupliquer le travail de l'opérateur.
      requirementIds: control.coversClauses
        .map((clause) => requirementIds.get(clause))
        .filter((id): id is string => id !== undefined),
    };
    store.controls.set(record.id, record);
    if (control.siteCode) controlsBySite.set(control.siteCode, record);
  }

  for (const source of spec.context) {
    const id = randomUUID();
    store.contextSources.set(id, {
      id,
      tenantId: spec.tenantId,
      sourceKey: source.sourceKey,
      reference: source.reference,
      summary: source.summary,
    });
  }

  // ------------------------------------------------------------- le programme
  const phases: ProgrammePhase[] = [];
  let cursor = `${spec.kickoff}T08:00:00.000Z`;
  for (const phase of spec.phases) {
    const startIso = cursor;
    const endIso = addDays(startIso, phase.weeks * 7);
    const done = new Date(endIso) <= now;
    const started = new Date(startIso) <= now;
    phases.push({
      key: phase.key,
      plannedStart: dateOnly(startIso),
      plannedEnd: dateOnly(endIso),
      actualEnd: done ? dateOnly(endIso) : null,
      status: done ? 'done' : started ? 'in_progress' : 'planned',
      internalEffortDays: phase.internalEffortDays,
      consultingDays: phase.consultingDays,
      objective: phase.objective,
      deliverables: phase.deliverables,
    });
    cursor = endIso;
  }
  const phaseByKey = new Map(phases.map((phase) => [phase.key, phase]));

  const stage1 = phaseByKey.get('stage_1')!;
  const stage2 = phaseByKey.get('stage_2')!;
  const sampled = spec.sites.filter((site) => site.sampledAtInitialAudit);

  const milestones: ProgrammeMilestone[] = [
    milestone('gap_analysis_done', { fr: 'Diagnostic initial restitué', en: 'Gap analysis delivered' },
      phaseByKey.get('gap_analysis')!.plannedEnd, now,
      { fr: `Écarts relevés sur ${CLAUSE_WORKFLOW_MAP.length} clauses évaluées`, en: `Gaps found across ${CLAUSE_WORKFLOW_MAP.length} assessed clauses` }),
    milestone('internal_audit_done', { fr: 'Première campagne d’audit interne close', en: 'First internal audit campaign closed' },
      phaseByKey.get('internal_audit')!.plannedEnd, now, null),
    milestone('management_review_done', { fr: 'Revue de direction tenue', en: 'Management review held' },
      phaseByKey.get('management_review')!.plannedEnd, now, null),
    milestone('stage_1', { fr: 'Audit étape 1', en: 'Stage 1 audit' }, stage1.plannedEnd, now,
      { fr: `${spec.budget.certificationAuditDays <= 4 ? 1 : 2} jour(s) d’audit sur le site principal`, en: `${spec.budget.certificationAuditDays <= 4 ? 1 : 2} audit day(s) at the main site` }),
    milestone('stage_2', { fr: 'Audit étape 2', en: 'Stage 2 audit' }, stage2.plannedEnd, now,
      { fr: `${sampled.length} site(s) échantillonné(s) sur ${spec.sites.length}`, en: `${sampled.length} of ${spec.sites.length} site(s) sampled` }),
    milestone('certificate', { fr: 'Certificat ISO 9001 délivré', en: 'ISO 9001 certificate issued' },
      phaseByKey.get('certified')!.plannedEnd, now,
      { fr: 'Cycle de trois ans, audits de surveillance annuels', en: 'Three-year cycle, annual surveillance audits' }),
  ];

  const programme: ImplementationProgramme = {
    id: randomUUID(),
    tenantId: spec.tenantId,
    driver: spec.driver,
    standard: 'ISO9001',
    kickoffDate: spec.kickoff,
    targetCertificationDate: phaseByKey.get('certified')!.plannedEnd,
    siteCount: spec.sites.length,
    sampledSiteCount: sampled.length,
    employeeCount: spec.employeeCount,
    phases,
    milestones,
    budget: spec.budget,
  };
  store.programmes.set(programme.id, programme);

  // ------------------------------------------------------------- les actions
  let actionCount = 0;
  let evidenceCount = 0;

  const hq = spec.sites.find((site) => site.isHeadquarters)!;

  for (const workflow of registry.list()) {
    const phase = phaseByKey.get(CLAUSE_PHASE[workflow.standardClause] ?? 'deployment')!;
    // 8.5 est rejouée séparément : elle est récurrente, pas ponctuelle.
    if (workflow.standardClause === '8.5') continue;

    // Les clauses opérationnelles se déclinent par site ; les clauses de
    // gouvernance restent portées par le siège.
    const targets = isSiteScoped(workflow.standardClause) ? spec.sites : [hq];

    for (const site of targets) {
      const action = createAction({
        store, registry, spec, workflow, site, siteIds, processIds,
        phase, random, now,
      });
      if (!action) continue;
      actionCount += 1;
      evidenceCount += executeAction({
        store, registry, spec, action, siteIds, controlsBySite, site, random, now,
      });
    }
  }

  // Contrôles de production récurrents : le volume qui fait la matière d'un audit.
  const deployment = phaseByKey.get('deployment')!;
  const productionWorkflow = registry.list().find((w) => w.standardClause === '8.5');
  if (productionWorkflow) {
    const from = new Date(deployment.plannedStart).getTime();
    const to = Math.min(new Date(stage2.plannedEnd).getTime(), now.getTime());
    for (const site of spec.sites) {
      for (let day = from; day <= to; day += 7 * DAY) {
        for (let index = 0; index < spec.productionControlsPerWeekPerSite; index += 1) {
          const scheduled = new Date(day + index * DAY + 6 * 3600_000).toISOString();
          if (new Date(scheduled) > now) continue;
          const action = createAction({
            store, registry, spec, workflow: productionWorkflow, site, siteIds, processIds,
            phase: deployment, random, now, scheduledAt: scheduled,
          });
          if (!action) continue;
          actionCount += 1;
          evidenceCount += executeAction({
            store, registry, spec, action, siteIds, controlsBySite, site, random, now,
          });
        }
      }
    }
  }

  // ----------------------------------------------- non-conformités et CAPA
  const { nonConformityCount, capaCount } = replayFindings({
    store, spec, siteIds, requirementIds, usersByRole, now,
  });

  return {
    tenantId: spec.tenantId,
    programme,
    actionCount,
    evidenceCount,
    nonConformityCount,
    capaCount,
  };

  // ------------------------------------------------------------------ outils
  function milestone(
    key: string,
    label: { fr: string; en: string },
    date: string,
    reference: Date,
    detail: { fr: string; en: string } | null,
  ): ProgrammeMilestone {
    return { key, label, date, achieved: new Date(date) <= reference, detail };
  }
}

function slug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/\s+/)[0]!;
}

/** Les clauses opérationnelles se pilotent site par site. */
function isSiteScoped(clause: string): boolean {
  return clause.startsWith('8.') || clause === '7.3' || clause === '9.2';
}

interface CreateActionArgs {
  store: Store;
  registry: WorkflowRegistry;
  spec: CompanySpec;
  workflow: WorkflowDefinition;
  site: SiteSpec;
  siteIds: Map<string, string>;
  processIds: Map<string, string>;
  phase: ProgrammePhase;
  random: () => number;
  now: Date;
  scheduledAt?: string;
}

function createAction(args: CreateActionArgs): ActionInstance | null {
  const { store, spec, workflow, site, siteIds, processIds, phase, random } = args;
  const definition = workflow.actions[0];
  if (!definition) return null;

  const assignee = pickAssignee(store, spec, site, definition.assignedRole);
  if (!assignee) return null;

  const start = new Date(phase.plannedStart).getTime();
  const end = new Date(phase.plannedEnd).getTime();
  const dueAt = args.scheduledAt ?? new Date(start + random() * (end - start)).toISOString();
  const createdAt = addDays(dueAt, -14);

  const action: ActionInstance = {
    id: randomUUID(),
    tenantId: spec.tenantId,
    workflowId: workflow.id,
    workflowVersion: workflow.version,
    actionDefinitionId: definition.actionId,
    title: definition.title,
    clause: workflow.standardClause,
    siteId: siteIds.get(site.code)!,
    processId: [...processIds.values()][0] ?? null,
    assignedTo: assignee.id,
    status: 'assigned',
    dueAt,
    startedAt: null,
    submittedAt: null,
    approvedAt: null,
    approvedBy: null,
    blockedReason: null,
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    deletedBy: null,
    deletionReason: null,
  };
  store.actions.set(action.id, action);
  return action;
}

function pickAssignee(
  store: Store,
  spec: CompanySpec,
  site: SiteSpec,
  role: string,
): UserProfile | undefined {
  const tenantUsers = store.usersOfTenant(spec.tenantId);
  const siteId = store.scoped(store.sites, spec.tenantId).find((s) => s.name === site.name)?.id;
  return (
    tenantUsers.find((user) => user.role === role && user.siteId === siteId) ??
    tenantUsers.find((user) => user.role === role) ??
    tenantUsers.find((user) => user.role === 'quality_manager')
  );
}

interface ExecuteArgs {
  store: Store;
  registry: WorkflowRegistry;
  spec: CompanySpec;
  action: ActionInstance;
  siteIds: Map<string, string>;
  controlsBySite: Map<string, Control>;
  site: SiteSpec;
  random: () => number;
  now: Date;
}

/**
 * Rejoue l'exécution d'une action à la date où elle a réellement eu lieu.
 *
 * Toutes les actions ne sont pas terminées : celles dont l'échéance est passée
 * et dont la phase est close sont approuvées, celles de la phase en cours sont
 * partiellement renseignées, et quelques-unes restent en retard — c'est ce que
 * montre le tableau de bord d'une organisation réelle.
 */
function executeAction(args: ExecuteArgs): number {
  const { store, registry, spec, action, controlsBySite, site, random, now } = args;
  const resolved = registry.resolve(action.workflowId, action.actionDefinitionId);
  if (!resolved) return 0;

  const due = new Date(action.dueAt!).getTime();
  const overdue = due < now.getTime();
  const draw = random();

  // Répartition des états, calée sur ce qu'on observe en fin de projet :
  // l'essentiel du passé est soldé, une minorité traîne.
  let outcome: 'approved' | 'submitted' | 'in_progress' | 'assigned' | 'blocked';
  if (overdue) {
    outcome = draw < 0.82 ? 'approved' : draw < 0.9 ? 'submitted' : draw < 0.96 ? 'in_progress' : 'blocked';
  } else {
    outcome = draw < 0.35 ? 'in_progress' : 'assigned';
  }
  if (outcome === 'assigned') return 0;

  const executedAt = overdue ? addDays(action.dueAt!, -1 - Math.floor(random() * 3)) : addDays(new Date().toISOString(), -1);
  action.startedAt = executedAt;
  action.status = 'in_progress';
  action.updatedAt = executedAt;

  const control = controlsBySite.get(site.code) ?? [...controlsBySite.values()][0];
  const steps = resolved.action.steps.filter((step) => step.stepType !== 'approval');
  const executedSteps = outcome === 'in_progress' ? steps.slice(0, Math.max(1, Math.ceil(steps.length / 2))) : steps;

  let evidenceCount = 0;
  let blockedOn: StepDefinition | null = null;

  executedSteps.forEach((step, index) => {
    const capturedAt = addDays(executedAt, index * 0.02);
    const forceBreach = outcome === 'blocked' && step.stepType === 'number_input' && !blockedOn;
    const value = answerForStep(step, control, random, forceBreach);
    const fileId = needsFile(step) ? createFile(store, spec.tenantId, action.assignedTo, capturedAt) : null;

    const submission: StepSubmission = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      actionId: action.id,
      stepId: step.stepId,
      value,
      unit: control?.unit ?? step.unit ?? null,
      justification: null,
      fileId,
      metadata: { stepType: step.stepType },
      submittedBy: action.assignedTo,
      submittedAt: capturedAt,
      triggeredGuardrails: forceBreach ? [step.guardrails[0]?.id ?? 'GUARDRAIL'] : [],
    };
    store.submissions.set(submission.id, submission);

    const retentionCategory = retentionCategoryForClause(action.clause);
    const evidence: Evidence = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      actionId: action.id,
      stepId: step.stepId,
      controlId: step.controlCode ? (control?.id ?? null) : null,
      requirementId:
        store.scoped(store.requirements, spec.tenantId).find((r) => r.clause === action.clause)?.id ?? null,
      processId: action.processId,
      userId: action.assignedTo,
      deviceId: null,
      evidenceType: evidenceTypeFor(step.stepType),
      fileId,
      value,
      unit: submission.unit,
      metadata: { stepType: step.stepType },
      checksum: computeEvidenceChecksum({
        actionId: action.id,
        stepId: step.stepId,
        value,
        unit: submission.unit,
        metadata: { stepType: step.stepType },
        userId: action.assignedTo,
        capturedAt,
        fileChecksum: fileId ? (store.files.get(fileId)?.checksum ?? null) : null,
      }),
      capturedAt,
      submittedAt: capturedAt,
      status: outcome === 'approved' ? 'validated' : 'pending',
      validatedBy: null,
      validatedAt: null,
      version: 1,
      supersedesId: null,
      createdAt: capturedAt,
      createdBy: action.assignedTo,
      retentionCategory,
      retainUntil: computeRetainUntil(retentionCategory, capturedAt),
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
    };
    store.evidence.set(evidence.id, evidence);
    evidenceCount += 1;
    if (forceBreach) blockedOn = step;
  });

  if (outcome === 'blocked' && blockedOn) {
    const step = blockedOn as StepDefinition;
    const guardrail = step.guardrails[0];
    action.status = 'blocked';
    action.blockedReason = guardrail?.message ?? {
      fr: 'Garde-fou déclenché',
      en: 'Guardrail triggered',
    };

    // Le moteur crée la non-conformité en exécution réelle : l'historique
    // rejoué doit produire exactement le même effet, sinon le jeu de données
    // décrit un système qui n'existe pas.
    if (guardrail?.action === 'block_and_create_nc') {
      const reference = `NC-${executedAt.slice(0, 4)}-A${String(store.nonConformities.size + 1).padStart(3, '0')}`;
      const nonConformity: NonConformity = {
        id: randomUUID(),
        tenantId: spec.tenantId,
        reference,
        clause: action.clause,
        title: {
          fr: `${step.title.fr} — valeur hors limite`,
          en: `${step.title.en} — value out of range`,
        },
        description: guardrail.message ?? {
          fr: 'Valeur relevée hors des bornes du contrôle du site.',
          en: 'Recorded value outside the site control limits.',
        },
        severity: guardrail.ncSeverity ?? 'major',
        status: 'open',
        sourceActionId: action.id,
        sourceStepId: step.stepId,
        detectedBy: action.assignedTo,
        detectedAt: executedAt,
        autoCreatedByGuardrail: guardrail.id,
        qualityManagerNotifiedAt: guardrail.ncSeverity === 'critical' ? executedAt : null,
        deletedAt: null,
        deletedBy: null,
        deletionReason: null,
      };
      store.nonConformities.set(nonConformity.id, nonConformity);
    }
    return evidenceCount;
  }

  if (outcome === 'in_progress') return evidenceCount;

  const submittedAt = addDays(executedAt, 0.2);
  action.status = 'submitted';
  action.submittedAt = submittedAt;
  action.updatedAt = submittedAt;

  if (outcome === 'submitted') return evidenceCount;

  const approver = store
    .usersOfTenant(spec.tenantId)
    .find((user) => user.role === 'quality_manager' && user.id !== action.assignedTo);
  if (!approver) return evidenceCount;

  const approvedAt = addDays(submittedAt, 1 + Math.floor(random() * 4));
  action.status = 'approved';
  action.approvedAt = approvedAt;
  action.approvedBy = approver.id;
  action.updatedAt = approvedAt;
  return evidenceCount;
}

function needsFile(step: StepDefinition): boolean {
  return ['photo', 'file_upload', 'signature'].includes(step.stepType);
}

function evidenceTypeFor(stepType: string): Evidence['evidenceType'] {
  if (stepType === 'photo') return 'photo';
  if (stepType === 'signature') return 'signature';
  if (stepType === 'file_upload') return 'file';
  return 'manual';
}

function createFile(store: Store, tenantId: string, userId: string, uploadedAt: string): string {
  const file: StoredFile = {
    id: randomUUID(),
    tenantId,
    bucket: 'evidence',
    objectKey: `${uploadedAt.slice(0, 10)}/${randomUUID()}.jpg`,
    mimeType: 'image/jpeg',
    sizeBytes: 180_000 + Math.floor(Math.random() * 400_000),
    checksum: randomUUID().replace(/-/g, '').padEnd(64, '0').slice(0, 64),
    uploadedBy: userId,
    uploadedAt,
  };
  store.files.set(file.id, file);
  return file.id;
}

/** Valeur plausible pour une étape, dans les bornes du contrôle du site. */
function answerForStep(
  step: StepDefinition,
  control: Control | undefined,
  random: () => number,
  forceBreach: boolean,
): string {
  switch (step.stepType) {
    case 'number_input':
    case 'sensor_value': {
      const min = control?.minValue ?? 1;
      const max = control?.maxValue ?? 10;
      if (forceBreach) return (max + 1 + random() * 4).toFixed(1);
      return (min + random() * (max - min)).toFixed(1);
    }
    case 'choice':
    case 'approval':
      // On évite systématiquement l'option qui bloque : elle est rejouée par les
      // constats, pas au hasard.
      return step.choices?.[0] ?? 'conforme';
    case 'checkbox':
      return (step.choices ?? []).join(',');
    case 'confirmation':
      return 'true';
    case 'date':
      return new Date().toISOString().slice(0, 10);
    case 'barcode_scan':
      return `LOT-${String(100000 + Math.floor(random() * 899999))}`;
    case 'qr_scan': {
      const rule = step.validationRule ?? '';
      if (rule.includes('QUAR')) return `QUAR-${String(100 + Math.floor(random() * 899))}`;
      if (rule.includes('POL')) return 'POL-QUAL-V2';
      if (rule.includes('DOC')) return 'DOC-PR-CONF-02';
      return `SCAN-${String(1000 + Math.floor(random() * 8999))}`;
    }
    case 'photo':
    case 'file_upload':
    case 'signature':
      return '';
    default:
      return textAnswerFor(step);
  }
}

interface ReplayFindingsArgs {
  store: Store;
  spec: CompanySpec;
  siteIds: Map<string, string>;
  requirementIds: Map<string, string>;
  usersByRole: Map<string, UserProfile[]>;
  now: Date;
}

/**
 * Rejoue les constats du projet : audit interne, production, audit étape 1.
 *
 * Les actions correctives sont laissées à des stades différents, parce qu'une
 * organisation réelle n'a jamais toutes ses CAPA au même point : certaines sont
 * closes, d'autres attendent la preuve de leur efficacité, et l'une a été
 * rouverte faute de résultat.
 */
function replayFindings(args: ReplayFindingsArgs): {
  nonConformityCount: number;
  capaCount: number;
} {
  const { store, spec, usersByRole, now } = args;
  const qualityManager = usersByRole.get('quality_manager')?.[0];
  const auditor = usersByRole.get('lead_auditor')?.[0] ?? qualityManager;
  if (!qualityManager) return { nonConformityCount: 0, capaCount: 0 };

  let nonConformityCount = 0;
  let capaCount = 0;

  spec.findings.forEach((finding, index) => {
    const detectedAt = addDays(`${spec.kickoff}T09:00:00.000Z`, finding.week * 7);
    if (new Date(detectedAt) > now) return;

    const detectedBy = finding.origin === 'internal_audit' ? (auditor ?? qualityManager) : qualityManager;
    const reference = `NC-${detectedAt.slice(0, 4)}-${String(index + 1).padStart(3, '0')}`;

    const nonConformity: NonConformity = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      reference,
      clause: finding.clause,
      title: finding.title,
      description: finding.description,
      severity: finding.severity,
      status: finding.capa === 'closed' ? 'closed' : finding.capa === 'none' ? 'open' : 'capa_open',
      sourceActionId: null,
      sourceStepId: null,
      detectedBy: detectedBy.id,
      detectedAt,
      autoCreatedByGuardrail: finding.origin === 'production' ? 'PARAM_ABOVE_MAX' : null,
      qualityManagerNotifiedAt: finding.severity === 'critical' ? detectedAt : null,
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
    };
    store.nonConformities.set(nonConformity.id, nonConformity);
    nonConformityCount += 1;

    if (finding.capa === 'none') return;

    const openedAt = addDays(detectedAt, 2);
    const implementedAt = addDays(openedAt, 21);
    const dueAt = addDays(implementedAt, spec.capaEffectivenessWaitMonths * 30);

    const reached = finding.capa;
    const capa: Capa = {
      id: randomUUID(),
      tenantId: spec.tenantId,
      reference: `CAPA-${detectedAt.slice(0, 4)}-${String(index + 1).padStart(3, '0')}`,
      nonConformityId: nonConformity.id,
      severity: finding.severity,
      status:
        reached === 'opened' ? 'root_cause_analysis'
        : reached === 'root_cause' ? 'action_planned'
        : reached === 'implemented' ? 'implemented'
        : reached === 'effectiveness_pending' ? 'implemented'
        : reached === 'reopened' ? 'reopened'
        : 'closed',
      immediateReaction:
        finding.origin === 'production'
          ? 'Production arrêtée sur le poste concerné et lot isolé en attente de statut.'
          : 'Constat notifié au pilote du processus le jour même.',
      rootCause: reached === 'opened' ? null : (finding.rootCause?.fr ?? null),
      rootCauseMethod: reached === 'opened' ? null : '5_why',
      correctiveAction: reached === 'opened' ? null : (finding.correctiveAction?.fr ?? null),
      ownerId: qualityManager.id,
      dueAt,
      effectivenessWaitMonths: spec.capaEffectivenessWaitMonths,
      implementedAt: ['implemented', 'effectiveness_pending', 'reopened', 'closed'].includes(reached)
        ? implementedAt
        : null,
      effectivenessDueAt: ['implemented', 'effectiveness_pending', 'reopened', 'closed'].includes(reached)
        ? dueAt
        : null,
      effectivenessIndicator: finding.indicator?.fr ?? null,
      effectivenessBaseline: finding.baseline ?? null,
      effectivenessCurrent: ['reopened', 'closed'].includes(reached) ? (finding.current ?? null) : null,
      effectivenessVerifiedAt: ['reopened', 'closed'].includes(reached) ? addDays(dueAt, 3) : null,
      effectivenessVerdict:
        reached === 'closed' ? 'effective' : reached === 'reopened' ? 'not_effective' : null,
      closedAt: reached === 'closed' ? addDays(dueAt, 5) : null,
      createdAt: openedAt,
      deletedAt: null,
      deletedBy: null,
      deletionReason: null,
    };
    store.capas.set(capa.id, capa);
    capaCount += 1;
  });

  return { nonConformityCount, capaCount };
}
