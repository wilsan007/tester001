import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';

export const DEMO_PASSWORD = 'demo';

export async function createTestApp(): Promise<FastifyInstance> {
  const app = await buildApp({
    logger: false,
    seed: 'fixture',
    config: { demoPassword: DEMO_PASSWORD, authSecret: 'test-secret' },
  });
  await app.ready();
  return app;
}

export interface Session {
  token: string;
  userId: string;
  tenantId: string;
}

export async function login(app: FastifyInstance, email: string): Promise<Session> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password: DEMO_PASSWORD },
  });
  if (response.statusCode !== 200) {
    throw new Error(`Login failed for ${email}: ${response.body}`);
  }
  const body = response.json();
  return { token: body.token, userId: body.user.id, tenantId: body.user.tenantId };
}

export function authHeaders(session: Session, locale: 'fr' | 'en' = 'fr'): Record<string, string> {
  return {
    authorization: `Bearer ${session.token}`,
    'accept-language': locale,
  };
}

/** Enregistre un fichier de preuve et retourne son identifiant. */
export async function registerFile(
  app: FastifyInstance,
  session: Session,
  objectKey: string,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/files',
    headers: authHeaders(session),
    payload: { bucket: 'evidence', objectKey, mimeType: 'image/jpeg', sizeBytes: 204_800 },
  });
  return response.json().file.id;
}

/** Identifiants d'actions du jeu de démonstration. */
export const SEEDED = {
  productionControlDemo: '11111111-1111-4111-8111-11111111aa01',
  contextAnalysisDemo: '11111111-1111-4111-8111-11111111aa02',
  riskDemo: '11111111-1111-4111-8111-11111111aa04',
  leadershipDemo: '11111111-1111-4111-8111-11111111aa03',
  productionControlBeta: '22222222-2222-4222-8222-22222222aa01',
} as const;

export const USERS = {
  marie: 'marie@demo.test',
  claire: 'claire@demo.test',
  paul: 'paul@demo.test',
  sofia: 'sofia@demo.test',
  pierre: 'pierre@beta.test',
} as const;
