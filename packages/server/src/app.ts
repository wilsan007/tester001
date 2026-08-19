import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import {
  DomainError,
  localizeDeep,
  negotiateLocale,
  type Locale,
  type UserProfile,
} from '@cep/shared';
import { ZodError } from 'zod';
import { loadConfig, type ServerConfig } from './config.js';
import { Store } from './db/store.js';
import { seedStore } from './db/seed.js';
import { seedImplementationJourneys } from './db/scenarios/index.js';
import { WorkflowRegistry } from './workflows/registry.js';
import { PROMPT_TEMPLATES } from './ai/prompt-templates.js';
import { TokenService } from './auth/token-service.js';
import { AuditService } from './services/audit-service.js';
import { EvidenceService } from './services/evidence-service.js';
import { NonConformityService } from './services/nonconformity-service.js';
import { ActionService } from './services/action-service.js';
import { AiDecompositionEngine } from './ai/engine.js';
import { TemplateAiProvider } from './ai/providers/template-provider.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerActionRoutes } from './routes/actions.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerEvidenceRoutes } from './routes/evidence.js';
import { registerFileRoutes } from './routes/files.js';
import { registerNonConformityRoutes } from './routes/nonconformities.js';
import { registerAuditRoutes } from './routes/audit.js';
import { registerDashboardRoutes } from './routes/dashboards.js';
import { registerWorkflowRoutes } from './routes/workflows.js';
import { registerProgrammeRoutes } from './routes/programme.js';

export interface AppServices {
  config: ServerConfig;
  store: Store;
  registry: WorkflowRegistry;
  tokens: TokenService;
  audit: AuditService;
  evidence: EvidenceService;
  nonConformities: NonConformityService;
  actions: ActionService;
  ai: AiDecompositionEngine;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Utilisateur authentifié, résolu depuis le jeton de session. */
    currentUser?: UserProfile;
    correlationId: string;
    /** Langue négociée pour la requête (`?locale=`, en-tête, puis défaut). */
    locale: Locale;
  }
  interface FastifyInstance {
    services: AppServices;
  }
}

/** Récupère l'utilisateur authentifié ou lève `ERR_UNAUTHENTICATED`. */
export function requireUser(request: FastifyRequest): UserProfile {
  if (!request.currentUser) throw new DomainError('ERR_UNAUTHENTICATED');
  return request.currentUser;
}

export interface BuildAppOptions {
  config?: Partial<ServerConfig>;
  /**
   * Jeu de données chargé au démarrage.
   *
   * `fixture` : deux petits tenants déterministes, utilisés par les tests.
   * `journeys` : deux entreprises en cours de première certification.
   * `all` (défaut) : les deux, pour la démonstration.
   */
  seed?: 'fixture' | 'journeys' | 'all';
  /** Injection d'un fournisseur IA alternatif (tests, mode hors ligne). */
  aiProvider?: ConstructorParameters<typeof AiDecompositionEngine>[2];
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const config = { ...loadConfig(), ...options.config } as ServerConfig;

  const registry = WorkflowRegistry.fromBundledDefinitions();

  // Un workflow qui référence un template inexistant basculerait silencieusement
  // en mode dégradé pour l'employé. On préfère refuser de démarrer : c'est une
  // erreur de configuration, pas une panne d'exécution.
  const missingTemplates = registry
    .listReferencedPromptTemplates()
    .filter((id) => !(id in PROMPT_TEMPLATES));
  if (missingTemplates.length > 0) {
    throw new Error(
      `Prompt templates référencés mais introuvables / referenced but missing: ${missingTemplates.join(', ')}`,
    );
  }

  const seedMode = options.seed ?? 'all';
  const store = new Store();
  if (seedMode !== 'journeys') seedStore(store, registry);
  if (seedMode !== 'fixture') seedImplementationJourneys(store, registry);

  const audit = new AuditService(store);
  const evidence = new EvidenceService(store, audit, registry);
  const nonConformities = new NonConformityService(store, audit, evidence);
  const actions = new ActionService(store, registry, audit, evidence, nonConformities);
  const provider = options.aiProvider ?? (await resolveProvider(config));
  const ai = new AiDecompositionEngine(store, registry, provider, {
    timeoutMs: config.ai.timeoutMs,
  });

  const services: AppServices = {
    config,
    store,
    registry,
    tokens: new TokenService(config.authSecret, config.accessTokenTtlSeconds),
    audit,
    evidence,
    nonConformities,
    actions,
    ai,
  };

  const app = Fastify({
    logger: options.logger ?? true,
    genReqId: () => randomUUID(),
  });

  app.decorate('services', services);

  await app.register(cors, { origin: config.corsOrigins, credentials: true });

  // Chaque requête porte un `correlation_id` propagé jusqu'à l'audit trail (§7.1),
  // et une langue négociée qui pilote la restitution de tous les libellés.
  app.addHook('onRequest', async (request, reply) => {
    const header = request.headers['x-correlation-id'];
    request.correlationId = typeof header === 'string' && header.length > 0 ? header : request.id;
    reply.header('x-correlation-id', request.correlationId);

    const explicit =
      (request.query as { locale?: string } | undefined)?.locale ??
      (typeof request.headers['x-locale'] === 'string' ? request.headers['x-locale'] : null);
    request.locale = negotiateLocale(request.headers['accept-language'], explicit);
    reply.header('content-language', request.locale);
    reply.header('vary', 'Accept-Language');
  });

  /**
   * Résolution des libellés bilingues juste avant sérialisation.
   *
   * Les services manipulent des `LocalizedText` ; le client reçoit des chaînes
   * déjà résolues dans la langue négociée. Un seul point de traduction évite
   * qu'une route oublie de localiser sa réponse.
   */
  app.addHook('preSerialization', async (request, _reply, payload) =>
    localizeDeep(payload, request.locale),
  );

  // Résolution de l'utilisateur : le contexte tenant est celui du jeton, jamais
  // celui d'un paramètre de requête (§7.3).
  app.addHook('preHandler', async (request) => {
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) return;

    const claims = services.tokens.verify(authorization.slice('Bearer '.length));
    const user = store.findScoped(store.users, claims.tenantId, claims.userId);
    if (!user) throw new DomainError('ERR_UNAUTHENTICATED', { reason: 'Utilisateur inconnu' });
    request.currentUser = user;
  });

  app.setErrorHandler((error, request, reply) => {
    const locale = request.locale ?? 'fr';

    if (error instanceof DomainError) {
      request.log.info({ code: error.code, details: error.details }, 'domain error');
      return reply.status(error.httpStatus).send(error.toPayload(locale));
    }
    if (error instanceof ZodError) {
      return reply
        .status(400)
        .send(new DomainError('ERR_INVALID_INPUT', { issues: error.issues }).toPayload(locale));
    }
    if ((error as { statusCode?: number }).statusCode === 400) {
      return reply.status(400).send(new DomainError('ERR_INVALID_INPUT').toPayload(locale));
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send({
      code: 'ERR_INTERNAL',
      message: locale === 'fr' ? 'Erreur interne' : 'Internal error',
      context: locale === 'fr' ? 'Exception non gérée' : 'Unhandled exception',
      locale,
    });
  });

  app.get('/health', async () => ({
    status: 'ok',
    workflows: registry.list().length,
    aiProvider: provider.name,
    tenants: store.tenants.size,
    actions: store.actions.size,
    evidence: store.evidence.size,
  }));

  await app.register(
    async (api) => {
      await registerAuthRoutes(api);
      await registerWorkflowRoutes(api);
      await registerActionRoutes(api);
      await registerAiRoutes(api);
      await registerEvidenceRoutes(api);
      await registerFileRoutes(api);
      await registerNonConformityRoutes(api);
      await registerAuditRoutes(api);
      await registerDashboardRoutes(api);
      await registerProgrammeRoutes(api);
    },
    { prefix: '/api/v1' },
  );

  return app;
}

async function resolveProvider(config: ServerConfig) {
  if (config.ai.provider !== 'anthropic') return new TemplateAiProvider();
  // Import différé : la plateforme démarre sans dépendance réseau ni clé API
  // lorsque le fournisseur statique est utilisé.
  const { AnthropicAiProvider } = await import('./ai/providers/anthropic-provider.js');
  return new AnthropicAiProvider({ model: config.ai.model });
}
