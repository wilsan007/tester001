import { EVIDENCE_MATRIX, isSupervisor, type UserProfile } from '@cep/shared';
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
   * Préparation à l'audit : pour chaque clause de la matrice des preuves
   * (Annexe A), état de la couverture opérationnelle du tenant.
   */
  auditReadiness(user: UserProfile) {
    const actions = this.store.scoped(this.store.actions, user.tenantId);
    const evidence = this.store.scoped(this.store.evidence, user.tenantId);
    const published = new Set(this.registry.list().map((workflow) => workflow.standardClause));

    const rows = EVIDENCE_MATRIX.map((row) => {
      const clauseActions = actions.filter((action) => action.clause === row.clause);
      const approved = clauseActions.filter((action) => action.status === 'approved').length;
      const clauseEvidence = evidence.filter((item) => {
        const action = this.store.actions.get(item.actionId);
        return action?.clause === row.clause;
      });

      let status: 'ready' | 'in_progress' | 'not_started' | 'no_workflow';
      if (!published.has(row.clause)) status = 'no_workflow';
      else if (approved > 0) status = 'ready';
      else if (clauseActions.length > 0) status = 'in_progress';
      else status = 'not_started';

      return {
        ...row,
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
}
