import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { localizedTextSchema } from '@cep/shared';
import { requireUser } from '../app.js';

const createNcSchema = z.object({
  clause: z.string().min(1),
  // Accepte soit un texte bilingue `{ fr, en }`, soit une chaîne simple qui sera
  // dupliquée dans les deux langues.
  title: localizedTextSchema,
  description: localizedTextSchema,
  severity: z.enum(['minor', 'major', 'critical']),
  sourceActionId: z.string().uuid().nullable().optional(),
});

const rootCauseSchema = z.object({
  rootCause: z.string().min(1),
  method: z.enum(['5_why', 'ishikawa', 'fault_tree']),
  correctiveAction: z.string().min(1),
});

const implementedSchema = z.object({
  effectivenessIndicator: z.string().min(1),
  effectivenessBaseline: z.number(),
});

const effectivenessSchema = z.object({
  currentValue: z.number(),
  verdict: z.enum(['effective', 'not_effective']),
});

export async function registerNonConformityRoutes(app: FastifyInstance): Promise<void> {
  const { nonConformities } = app.services;

  app.get('/nonconformities', async (request, reply) => {
    const user = requireUser(request);
    return reply.send({ nonconformities: nonConformities.list(user.tenantId) });
  });

  app.post('/nonconformities', async (request, reply) => {
    const user = requireUser(request);
    const body = createNcSchema.parse(request.body ?? {});
    const created = nonConformities.create({
      tenantId: user.tenantId,
      clause: body.clause,
      title: body.title,
      description: body.description,
      severity: body.severity,
      detectedBy: user.id,
      sourceActionId: body.sourceActionId ?? null,
      correlationId: request.correlationId,
    });
    return reply.status(201).send({ nonconformity: created });
  });

  app.post<{ Params: { id: string } }>('/nonconformities/:id/capa', async (request, reply) => {
    const user = requireUser(request);
    const body = z
      .object({ immediateReaction: z.string().nullable().optional() })
      .parse(request.body ?? {});

    const capa = nonConformities.openCapa({
      tenantId: user.tenantId,
      nonConformityId: request.params.id,
      ownerId: user.id,
      immediateReaction: body.immediateReaction ?? null,
      correlationId: request.correlationId,
    });
    return reply.status(201).send({ capa });
  });

  app.get('/capa', async (request, reply) => {
    const user = requireUser(request);
    return reply.send({ capas: nonConformities.listCapas(user.tenantId) });
  });

  app.post<{ Params: { id: string } }>('/capa/:id/root-cause', async (request, reply) => {
    const user = requireUser(request);
    const body = rootCauseSchema.parse(request.body ?? {});
    return reply.send({
      capa: nonConformities.recordRootCause({
        tenantId: user.tenantId,
        capaId: request.params.id,
        userId: user.id,
        correlationId: request.correlationId,
        ...body,
      }),
    });
  });

  app.post<{ Params: { id: string } }>('/capa/:id/implemented', async (request, reply) => {
    const user = requireUser(request);
    const body = implementedSchema.parse(request.body ?? {});
    return reply.send({
      capa: nonConformities.markImplemented({
        tenantId: user.tenantId,
        capaId: request.params.id,
        userId: user.id,
        correlationId: request.correlationId,
        ...body,
      }),
    });
  });

  /** Vérification d'efficacité — préalable obligatoire à toute clôture. */
  app.post<{ Params: { id: string } }>(
    '/capa/:id/effectiveness-check',
    async (request, reply) => {
      const user = requireUser(request);
      const body = effectivenessSchema.parse(request.body ?? {});
      return reply.send({
        capa: nonConformities.recordEffectivenessCheck({
          tenantId: user.tenantId,
          capaId: request.params.id,
          userId: user.id,
          correlationId: request.correlationId,
          ...body,
        }),
      });
    },
  );

  app.post<{ Params: { id: string } }>('/capa/:id/close', async (request, reply) => {
    const user = requireUser(request);
    return reply.send({
      capa: nonConformities.closeCapa({
        tenantId: user.tenantId,
        capaId: request.params.id,
        userId: user.id,
        correlationId: request.correlationId,
      }),
    });
  });
}
