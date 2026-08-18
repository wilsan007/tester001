import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DomainError } from '@cep/shared';
import { requireUser } from '../app.js';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  const { store, tokens, config, audit } = app.services;

  app.post('/auth/login', async (request, reply) => {
    const body = loginSchema.parse(request.body);

    const user = [...store.users.values()].find((item) => item.email === body.email);
    // Le mot de passe partagé n'existe que pour le jeu de démonstration ; en
    // production, la vérification est déléguée au fournisseur d'identité (§7.1).
    if (!user || body.password !== config.demoPassword) {
      throw new DomainError('ERR_UNAUTHENTICATED', { reason: 'Identifiants invalides' });
    }

    const issued = tokens.issue({ userId: user.id, tenantId: user.tenantId, role: user.role });

    audit.record({
      tenantId: user.tenantId,
      userId: user.id,
      correlationId: request.correlationId,
      eventType: 'auth.login',
      objectType: 'user',
      objectId: user.id,
    });

    return reply.send({ ...issued, user });
  });

  app.post('/auth/refresh', async (request, reply) => {
    const user = requireUser(request);
    const issued = tokens.issue({ userId: user.id, tenantId: user.tenantId, role: user.role });
    return reply.send({ ...issued, user });
  });

  app.get('/tenants/me', async (request, reply) => {
    const user = requireUser(request);
    const tenant = store.tenants.get(user.tenantId);
    if (!tenant) throw new DomainError('ERR_NOT_FOUND', { tenantId: user.tenantId });

    return reply.send({
      tenant,
      user,
      site: user.siteId ? store.sites.get(user.siteId) : null,
    });
  });
}
