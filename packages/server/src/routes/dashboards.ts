import type { FastifyInstance } from 'fastify';
import { DomainError, isSupervisor } from '@cep/shared';
import { requireUser } from '../app.js';
import { DashboardService } from '../services/dashboard-service.js';

export async function registerDashboardRoutes(app: FastifyInstance): Promise<void> {
  const dashboards = new DashboardService(app.services.store, app.services.registry);

  app.get('/dashboard/employee', async (request, reply) => {
    const user = requireUser(request);
    return reply.send(dashboards.employee(user));
  });

  app.get('/dashboard/manager', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) throw new DomainError('ERR_FORBIDDEN_ROLE');
    return reply.send(dashboards.manager(user));
  });

  app.get('/dashboard/quality', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) throw new DomainError('ERR_FORBIDDEN_ROLE');
    return reply.send(dashboards.quality(user));
  });

  app.get('/dashboard/audit-readiness', async (request, reply) => {
    const user = requireUser(request);
    if (!isSupervisor(user.role)) throw new DomainError('ERR_FORBIDDEN_ROLE');
    return reply.send(dashboards.auditReadiness(user));
  });
}
