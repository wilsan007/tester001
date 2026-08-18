import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DomainError, isSupervisor } from '@cep/shared';
import { requireUser } from '../app.js';

export async function registerAuditRoutes(app: FastifyInstance): Promise<void> {
  const { audit, evidence, store } = app.services;

  /** Journal d'audit du tenant — lecture réservée à la supervision (§7.3). */
  app.get('/audit-log', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) throw new DomainError('ERR_FORBIDDEN_ROLE');

    const query = z
      .object({ objectId: z.string().optional(), limit: z.coerce.number().int().positive().max(500).optional() })
      .parse(request.query ?? {});

    return reply.send({ entries: audit.list(user.tenantId, query) });
  });

  /** Reconstitution de la chaîne de traçabilité d'une preuve (§6.3). */
  app.get<{ Params: { evidenceId: string } }>(
    '/audit-log/trace/:evidenceId',
    async (request, reply) => {
      const user = requireUser(request);
      const trace = evidence.trace(user.tenantId, request.params.evidenceId);
      const entries = audit.list(user.tenantId, { objectId: request.params.evidenceId });
      return reply.send({ trace, entries });
    },
  );

  /** Alertes d'intégrité déclenchées par les garde-fous. */
  app.get('/audit-log/integrity-alerts', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) throw new DomainError('ERR_FORBIDDEN_ROLE');
    return reply.send({
      alerts: store.integrityAlerts
        .filter((alert) => alert.tenantId === user.tenantId)
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    });
  });
}
