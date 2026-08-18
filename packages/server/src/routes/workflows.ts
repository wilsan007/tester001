import type { FastifyInstance } from 'fastify';
import { CLAUSE_WORKFLOW_MAP, DomainError, EVIDENCE_MATRIX, STEP_TYPE_CATALOG } from '@cep/shared';
import { requireUser } from '../app.js';

export async function registerWorkflowRoutes(app: FastifyInstance): Promise<void> {
  const { registry } = app.services;

  /** Catalogue des workflows publiés, avec leur couverture de clause. */
  app.get('/workflows', async (request, reply) => {
    requireUser(request);
    const published = new Set(registry.list().map((workflow) => workflow.id));

    return reply.send({
      workflows: registry.list().map((workflow) => ({
        id: workflow.id,
        name: workflow.name,
        clause: workflow.standardClause,
        version: workflow.version,
        frequency: workflow.frequency,
        ownerRole: workflow.ownerRole,
        actionCount: workflow.actions.length,
        stepCount: workflow.actions.reduce((total, action) => total + action.steps.length, 0),
      })),
      // Vue de couverture : quelles clauses disposent déjà d'un workflow exécutable.
      clauseCoverage: CLAUSE_WORKFLOW_MAP.map((entry) => ({
        ...entry,
        implemented: published.has(entry.workflowId),
      })),
    });
  });

  app.get<{ Params: { workflowId: string } }>('/workflows/:workflowId', async (request, reply) => {
    requireUser(request);
    const workflow = registry.get(request.params.workflowId);
    if (!workflow) throw new DomainError('ERR_NOT_FOUND', { workflowId: request.params.workflowId });
    return reply.send({ workflow });
  });

  /** Référentiels statiques utiles au frontend (Annexes A et B). */
  app.get('/reference/step-types', async (request, reply) => {
    requireUser(request);
    return reply.send({ stepTypes: STEP_TYPE_CATALOG });
  });

  app.get('/reference/evidence-matrix', async (request, reply) => {
    requireUser(request);
    return reply.send({ matrix: EVIDENCE_MATRIX });
  });
}
