export interface ServerConfig {
  port: number;
  host: string;
  /** Secret de signature des jetons de session (adaptateur d'auth de développement). */
  authSecret: string;
  accessTokenTtlSeconds: number;
  /** Mot de passe partagé du jeu de démonstration. */
  demoPassword: string;
  ai: {
    provider: 'template' | 'anthropic';
    model: string;
    /** SLA §5.3 : au-delà, bascule en mode dégradé. */
    timeoutMs: number;
  };
  corsOrigins: string[];
}

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function loadConfig(): ServerConfig {
  const provider = process.env['AI_PROVIDER'] === 'anthropic' ? 'anthropic' : 'template';

  return {
    port: numberFromEnv('PORT', 3001),
    host: process.env['HOST'] ?? '0.0.0.0',
    authSecret: process.env['AUTH_SECRET'] ?? 'dev-secret-a-remplacer-en-production',
    accessTokenTtlSeconds: numberFromEnv('ACCESS_TOKEN_TTL', 8 * 60 * 60),
    demoPassword: process.env['DEMO_PASSWORD'] ?? 'demo',
    ai: {
      provider,
      model: process.env['AI_MODEL'] ?? 'claude-opus-5',
      timeoutMs: numberFromEnv('AI_TIMEOUT_MS', 5_000),
    },
    corsOrigins: (process.env['CORS_ORIGINS'] ?? 'http://localhost:5173').split(','),
  };
}
