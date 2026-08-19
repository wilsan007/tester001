import {
  CLAUSE_WORKFLOW_MAP,
  EVIDENCE_MATRIX,
  isSupervisor,
  type EvidenceMatrixRow,
  type UserProfile,
} from '@cep/shared';
import type { Store } from '../db/store.js';
import type { WorkflowRegistry } from '../workflows/registry.js';

/** Tableaux de bord — §7.2 (`/dashboard/*`). */
export class DashboardService {
  constructor(
    private readonly store: Store,
    private readonly registry: WorkflowRegistry,
  ) {}

  employee(user: UserProfile) {
    const mine = this.store
      .scoped(this.store.actions, user.tenantId)
      .filter((action) => action.assignedTo === user.id);

    const now = Date.now();
    return {
      assigned: mine.filter((action) => action.status === 'assigned').length,
      inProgress: mine.filter((action) => action.status === 'in_progress').length,
      blocked: mine.filter((action) => action.status === 'blocked').length,
      submitted: mine.filter((action) => action.status === 'submitted').length,
      overdue: mine.filter(
        (action) =>
          action.dueAt !== null &&
          new Date(action.dueAt).getTime() < now &&
          !['approved', 'submitted'].includes(action.status),
      ).length,
      nextDue: mine
        .filter((action) => action.dueAt !== null && action.status !== 'approved')
        .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''))
        .slice(0, 5),
    };
  }

  manager(user: UserProfile) {
    const actions = this.store.scoped(this.store.actions, user.tenantId);
    const byStatus = actions.reduce<Record<string, number>>((accumulator, action) => {
      accumulator[action.status] = (accumulator[action.status] ?? 0) + 1;
      return accumulator;
    }, {});

    const byAssignee = this.store.usersOfTenant(user.tenantId).map((profile) => ({
      userId: profile.id,
      fullName: profile.fullName,
      role: profile.role,
      open: actions.filter(
        (action) => action.assignedTo === profile.id && !['approved'].includes(action.status),
      ).length,
    }));

    return { byStatus, byAssignee, total: actions.length };
  }

  quality(user: UserProfile) {
    const nonConformities = this.store.scoped(this.store.nonConformities, user.tenantId);
    const capas = this.store.scoped(this.store.capas, user.tenantId);

    return {
      nonConformities: {
        total: nonConformities.length,
        open: nonConformities.filter((nc) => nc.status !== 'closed').length,
        critical: nonConformities.filter((nc) => nc.severity === 'critical').length,
        autoDetected: nonConformities.filter((nc) => nc.autoCreatedByGuardrail !== null).length,
      },
      capas: {
        total: capas.length,
        awaitingEffectiveness: capas.filter(
          (capa) => capa.status === 'implemented' || capa.status === 'effectiveness_check',
        ).length,
        reopened: capas.filter((capa) => capa.status === 'reopened').length,
        closed: capas.filter((capa) => capa.status === 'closed').length,
      },
      integrityAlerts: this.store.integrityAlerts.filter((alert) => alert.tenantId === user.tenantId)
        .length,
    };
  }

  /**
   * Préparation à l'audit.
   *
   * La matrice des preuves (Annexe A) fait référence pour les clauses qu'elle
   * couvre. Les autres clauses disposant d'un workflow publié sont ajoutées, avec
   * des attentes dérivées de la définition du workflow lui-même. `source` indique
   * la provenance de la ligne, pour que l'auditeur distingue ce qui est cadré par
   * la matrice de ce qui en est déduit.
   */
  auditReadiness(user: UserProfile) {
    const actions = this.store.scoped(this.store.actions, user.tenantId);
    const evidence = this.store.scoped(this.store.evidence, user.tenantId);
    const publishedByClause = new Map(
      this.registry.list().map((workflow) => [workflow.standardClause, workflow]),
    );
    const matrixByClause = new Map(EVIDENCE_MATRIX.map((row) => [row.clause, row]));

    const clauses = [...new Set([...matrixByClause.keys(), ...publishedByClause.keys()])].sort(
      (a, b) => a.localeCompare(b, undefined, { numeric: true }),
    );

    const rows = clauses.map((clause) => {
      const workflow = publishedByClause.get(clause);
      const row = matrixByClause.get(clause) ?? this.deriveMatrixRow(clause, workflow);

      const clauseActions = actions.filter((action) => action.clause === clause);
      const approved = clauseActions.filter((action) => action.status === 'approved').length;
      const clauseEvidence = evidence.filter((item) => {
        const action = this.store.findScoped(this.store.actions, user.tenantId, item.actionId);
        return action?.clause === clause;
      });

      let status: 'ready' | 'in_progress' | 'not_started' | 'no_workflow';
      if (!workflow) status = 'no_workflow';
      else if (approved > 0) status = 'ready';
      else if (clauseActions.length > 0) status = 'in_progress';
      else status = 'not_started';

      return {
        ...row,
        workflowId: workflow?.id ?? null,
        source: matrixByClause.has(clause) ? ('evidence_matrix' as const) : ('workflow' as const),
        actionCount: clauseActions.length,
        approvedCount: approved,
        evidenceCount: clauseEvidence.length,
        status,
      };
    });

    const readiness = rows.filter((row) => row.status === 'ready').length / (rows.length || 1);

    return {
      rows,
      readinessRatio: Number(readiness.toFixed(2)),
      supervisorView: isSupervisor(user.role),
    };
  }

  /**
   * Attentes déduites d'un workflow publié, pour une clause absente de la
   * matrice de l'Annexe A. Rien n'est inventé : le titre vient de la table de
   * correspondance, la fréquence et le responsable de la définition du workflow.
   */
  private deriveMatrixRow(
    clause: string,
    workflow: ReturnType<WorkflowRegistry['list']>[number] | undefined,
  ): EvidenceMatrixRow {
    const mapping = CLAUSE_WORKFLOW_MAP.find((entry) => entry.clause === clause);
    const evidenceRequirements = [
      ...new Set(workflow?.actions.flatMap((action) => action.evidenceRequired) ?? []),
    ];

    return {
      clause,
      operationalRequirement: mapping?.title ?? { fr: clause, en: clause },
      evidenceType: {
        fr: evidenceRequirements.length > 0 ? evidenceRequirements.join(', ') : 'à définir',
        en: evidenceRequirements.length > 0 ? evidenceRequirements.join(', ') : 'to be defined',
      },
      frequency: FREQUENCY_LABELS[workflow?.frequency ?? 'event_based'] ?? {
        fr: "À l'événement",
        en: 'Event-driven',
      },
      responsibleRole: workflow?.ownerRole ?? 'quality_manager',
    };
  }
}

/** Libellés bilingues des fréquences déclarées par les workflows. */
const FREQUENCY_LABELS: Record<string, { fr: string; en: string }> = {
  annual: { fr: 'Annuelle', en: 'Annual' },
  quarterly: { fr: 'Trimestrielle', en: 'Quarterly' },
  monthly: { fr: 'Mensuelle', en: 'Monthly' },
  weekly: { fr: 'Hebdomadaire', en: 'Weekly' },
  event_based: { fr: "À l'événement", en: 'Event-driven' },
  continuous: { fr: 'Continue', en: 'Continuous' },
  per_batch: { fr: 'Par lot', en: 'Per batch' },
};
