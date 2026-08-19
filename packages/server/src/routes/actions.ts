import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../app.js';
import type { RequestActor } from '../services/action-service.js';

const stepSubmissionSchema = z.object({
  value: z.string().nullable().optional(),
  justification: z.string().nullable().optional(),
  fileId: z.string().uuid().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const approvalSchema = z.object({
  decision: z.enum(['approuve', 'rejete']),
  comment: z.string().nullable().optional(),
});

const exceptionSchema = z.object({
  resolution: z.string().min(1),
  nonConformityId: z.string().uuid().nullable().optional(),
});

export function actorFrom(request: FastifyRequest): RequestActor {
  const deviceHeader = request.headers['x-device-id'];
  return {
    user: requireUser(request),
    correlationId: request.correlationId,
    deviceId: typeof deviceHeader === 'string' ? deviceHeader : null,
  };
}

export async function registerActionRoutes(app: FastifyInstance): Promise<void> {
  const { actions } = app.services;

  /** Liste des actions terrain assignées à l'employé connecté. */
  app.get('/actions/assigned', async (request, reply) => {
    const actor = actorFrom(request);
    return reply.send({ actions: actions.listAssigned(actor) });
  });

  app.get<{ Params: { id: string } }>('/actions/:id', async (request, reply) => {
    const actor = actorFrom(request);
    const detail = actions.detail(actor, request.params.id);
    return reply.send(detail);
  });

  app.post<{ Params: { id: string } }>('/actions/:id/start', async (request, reply) => {
    const actor = actorFrom(request);
    return reply.send({ action: actions.start(actor, request.params.id) });
  });

  app.post<{ Params: { id: string; stepId: string } }>(
    '/actions/:id/steps/:stepId/submit',
    async (request, reply) => {
      const actor = actorFrom(request);
      const body = stepSubmissionSchema.parse(request.body ?? {});
      const result = actions.submitStep(actor, request.params.id, request.params.stepId, body);
      return reply.send(result);
    },
  );

  /**
   * Dépôt d'une preuve additionnelle sur une étape (photo, document) sans
   * resoumettre la valeur de l'étape.
   */
  app.post<{ Params: { id: string; stepId: string } }>(
    '/actions/:id/steps/:stepId/evidence',
    async (request, reply) => {
      const actor = actorFrom(request);
      const body = z
        .object({
          evidenceType: z.enum(['manual', 'photo', 'file', 'sensor', 'system', 'signature']),
          value: z.string().nullable().optional(),
          unit: z.string().nullable().optional(),
          fileId: z.string().uuid().nullable().optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .parse(request.body ?? {});

      const action = actions.loadAction(actor, request.params.id);
      actions.assertOpenForEvidence(action);

      const evidence = app.services.evidence.capture({
        tenantId: action.tenantId,
        actionId: action.id,
        stepId: request.params.stepId,
        userId: actor.user.id,
        deviceId: actor.deviceId ?? null,
        evidenceType: body.evidenceType,
        value: body.value ?? null,
        unit: body.unit ?? null,
        fileId: body.fileId ?? null,
        metadata: body.metadata ?? {},
        correlationId: actor.correlationId,
      });
      return reply.status(201).send({ evidence });
    },
  );

  app.post<{ Params: { id: string } }>('/actions/:id/submit', async (request, reply) => {
    const actor = actorFrom(request);
    return reply.send({ action: actions.submitAction(actor, request.params.id) });
  });

  app.post<{ Params: { id: string } }>('/actions/:id/approve', async (request, reply) => {
    const actor = actorFrom(request);
    const body = approvalSchema.parse(request.body ?? {});
    return reply.send({ action: actions.approve(actor, request.params.id, body) });
  });

  /** Traitement d'exception : lève un blocage après décision documentée. */
  app.post<{ Params: { id: string } }>('/actions/:id/exception', async (request, reply) => {
    const actor = actorFrom(request);
    const body = exceptionSchema.parse(request.body ?? {});
    return reply.send({ action: actions.resolveException(actor, request.params.id, body) });
  });
}
