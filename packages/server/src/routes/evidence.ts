import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RETENTION_RULES } from '@cep/shared';
import { requireUser } from '../app.js';
import { actorFrom } from './actions.js';

const captureSchema = z.object({
  actionId: z.string().uuid(),
  stepId: z.string().min(1).nullable().optional(),
  evidenceType: z.enum(['manual', 'photo', 'file', 'sensor', 'system', 'signature']),
  value: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  fileId: z.string().uuid().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  supersedesId: z.string().uuid().nullable().optional(),
});

export async function registerEvidenceRoutes(app: FastifyInstance): Promise<void> {
  const { evidence, actions } = app.services;

  app.post('/evidence', async (request, reply) => {
    const actor = actorFrom(request);
    const body = captureSchema.parse(request.body ?? {});
    // Passe par le service d'actions afin d'appliquer l'isolation tenant avant
    // toute écriture de preuve.
    const action = actions.loadAction(actor, body.actionId);
    actions.assertOpenForEvidence(action);

    const captured = evidence.capture({
      tenantId: action.tenantId,
      actionId: action.id,
      stepId: body.stepId ?? null,
      userId: actor.user.id,
      deviceId: actor.deviceId ?? null,
      evidenceType: body.evidenceType,
      value: body.value ?? null,
      unit: body.unit ?? null,
      fileId: body.fileId ?? null,
      metadata: body.metadata ?? {},
      supersedesId: body.supersedesId ?? null,
      correlationId: actor.correlationId,
    });

    return reply.status(201).send({ evidence: captured });
  });

  app.get<{ Params: { id: string } }>('/evidence/:id', async (request, reply) => {
    const user = requireUser(request);
    const found = evidence.get(user, request.params.id);
    return reply.send({
      evidence: found,
      retention: RETENTION_RULES[found.retentionCategory as keyof typeof RETENTION_RULES] ?? null,
    });
  });

  /** Validation d'une preuve par la supervision. */
  app.post<{ Params: { id: string } }>('/evidence/:id/validate', async (request, reply) => {
    const user = requireUser(request);
    return reply.send({
      evidence: evidence.validate(user, request.params.id, request.correlationId),
    });
  });

  /**
   * Chaîne de traçabilité complète (§6.3) : WHO / WHAT / WHEN / WHERE / WHY /
   * WHICH VERSION / WHICH OBJECT / WHICH EVIDENCE.
   */
  app.get<{ Params: { id: string } }>('/evidence/:id/trace', async (request, reply) => {
    const user = requireUser(request);
    return reply.send({ trace: evidence.trace(user, request.params.id) });
  });

  /**
   * Suppression logique uniquement : la preuve reste auditable, avec l'auteur
   * du retrait et son motif (§2.4).
   */
  app.delete<{ Params: { id: string } }>('/evidence/:id', async (request, reply) => {
    const user = requireUser(request);
    const body = z
      .object({ reason: z.string().min(1) })
      .parse(request.body ?? {});

    return reply.send({
      evidence: evidence.softDelete({
        user,
        evidenceId: request.params.id,
        reason: body.reason,
        correlationId: request.correlationId,
      }),
    });
  });
}
