import type { FastifyInstance } from 'fastify';
import { DomainError, programmeCost, programmeProgress } from '@cep/shared';
import { requireUser } from '../app.js';

/**
 * Programme de mise en conformité du tenant.
 *
 * Répond à la question que pose toute direction pendant un projet de
 * certification : où en sommes-nous, combien cela a-t-il coûté, et que
 * reste-t-il à faire avant l'audit ?
 */
export async function registerProgrammeRoutes(app: FastifyInstance): Promise<void> {
  const { store } = app.services;

  app.get('/programme', async (request, reply) => {
    const user = requireUser(request);
    const programme = store.programmeOf(user.tenantId);
    if (!programme) throw new DomainError('ERR_NOT_FOUND', { tenantId: user.tenantId });

    const progress = programmeProgress(programme);
    const cost = programmeCost(programme.budget);

    // Le nombre de jours écoulés et restants évite au lecteur de le recalculer.
    const kickoff = new Date(programme.kickoffDate).getTime();
    const target = new Date(programme.targetCertificationDate).getTime();
    const now = Date.now();
    const day = 86_400_000;

    return reply.send({
      programme,
      progress,
      cost,
      schedule: {
        elapsedDays: Math.max(0, Math.round((now - kickoff) / day)),
        remainingDays: Math.round((target - now) / day),
        totalDays: Math.round((target - kickoff) / day),
        durationMonths: Number(((target - kickoff) / (30.44 * day)).toFixed(1)),
      },
    });
  });
}
