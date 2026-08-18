import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AI_RULES, DomainError, isSupervisor } from '@cep/shared';
import { requireUser } from '../app.js';
import { actorFrom } from './actions.js';

const guidanceSchema = z.object({
  actionId: z.string().uuid(),
  stepId: z.string().min(1),
});

export async function registerAiRoutes(app: FastifyInstance): Promise<void> {
  const { ai, actions, registry } = app.services;

  /**
   * Guidage IA — décomposition d'une étape existante.
   * L'endpoint ne crée rien : il refuse toute étape absente du référentiel (R1).
   */
  app.post('/ai/guidance', async (request, reply) => {
    const actor = actorFrom(request);
    const body = guidanceSchema.parse(request.body ?? {});

    const action = actions.loadAction(actor, body.actionId);
    const guidance = await ai.guide(
      { actor: actor.user, correlationId: actor.correlationId, locale: request.locale },
      action,
      body.stepId,
    );

    const resolved = registry.resolveStep(action.workflowId, action.actionDefinitionId, body.stepId);
    if (!resolved) throw new DomainError('ERR_NOT_FOUND', { stepId: body.stepId });

    // R4 : l'employé ne voit que les décompositions validées ; le responsable
    // qualité voit le brouillon afin de pouvoir le valider.
    const visible = isSupervisor(actor.user.role)
      ? guidance
      : ai.employeeView(guidance, resolved.step);

    return reply.send({
      guidance: visible,
      microSteps: visible.microSteps,
      sources: visible.sourceReferences,
      confidence: visible.aiConfidence,
      // Badge « Source manquante » (R3) lorsqu'aucune source n'a pu être citée.
      sourceMissing: visible.sourceReferences.length === 0 && !visible.degraded,
    });
  });

  /** Validation humaine d'une décomposition en brouillon (R4). */
  app.post('/ai/guidance/validate', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { requiredRole: 'quality_manager' });
    }
    const body = guidanceSchema.parse(request.body ?? {});
    const guidance = ai.validateDraft(user.tenantId, body.actionId, body.stepId, request.locale);
    return reply.send({ guidance });
  });

  /** Journal des interactions IA — §5.3 (réservé à la supervision). */
  app.get('/ai/interactions', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) {
      throw new DomainError('ERR_FORBIDDEN_ROLE', { requiredRole: 'quality_manager' });
    }
    const entries = app.services.store.aiInteractionLog
      .filter((entry) => entry.tenantId === user.tenantId)
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 100);
    return reply.send({ interactions: entries, rules: AI_RULES });
  });
}
