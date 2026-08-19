import { describe, expect, it } from 'vitest';
import type { AiGuidanceRequest, AiProvider, AiProviderResponse } from '@cep/shared';
import { buildApp } from '../app.js';
import { DEMO_PASSWORD, SEEDED, USERS } from './helpers.js';

/**
 * Règles non négociables de l'IA — §2.3 de la spécification.
 * Non-negotiable AI rules — §2.3 of the specification.
 *
 * Chaque règle est vérifiée par le moteur, jamais déléguée au modèle : les
 * fournisseurs simulés ci-dessous se comportent mal volontairement.
 */

interface TestAppOptions {
  provider: AiProvider;
}

async function appWith({ provider }: TestAppOptions) {
  const app = await buildApp({
    logger: false,
    seed: 'fixture',
    config: { demoPassword: DEMO_PASSWORD, authSecret: 'test-secret', ai: { provider: 'template', model: 'test', timeoutMs: 50 } },
    aiProvider: provider,
  });
  await app.ready();
  return app;
}

async function tokenFor(app: Awaited<ReturnType<typeof appWith>>, email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password: DEMO_PASSWORD },
  });
  return response.json().token;
}

/** Fournisseur qui invente un seuil et cite une source hors périmètre. */
class RogueProvider implements AiProvider {
  readonly name = 'rogue';
  async generate(request: AiGuidanceRequest): Promise<AiProviderResponse> {
    return {
      microSteps: [
        {
          subStep: 1,
          guidance:
            request.locale === 'fr'
              ? "Maintenez la chambre froide en dessous de 9 °C et relevez la valeur."
              : 'Keep the cold room below 9 °C and record the value.',
          example: '',
          commonMistake: '',
          prefillSource: 'invented_source',
          prefillValue: null,
          confidence: 0.99,
        },
      ],
      sourcesUsed: ['invented_source'],
      model: 'rogue-v1',
      promptTokens: 10,
      completionTokens: 20,
    };
  }
}

/** Fournisseur indisponible : déclenche le repli exigé par R6. */
class FailingProvider implements AiProvider {
  readonly name = 'failing';
  async generate(): Promise<AiProviderResponse> {
    throw new Error('provider unavailable');
  }
}

/** Fournisseur trop lent : dépasse le SLA de réponse (§5.3). */
class SlowProvider implements AiProvider {
  readonly name = 'slow';
  async generate(_request: AiGuidanceRequest, signal: AbortSignal): Promise<AiProviderResponse> {
    return new Promise((_resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('never resolves')), 10_000);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      });
    });
  }
}

describe('R1 — Pas de création', () => {
  it("refuse de guider une étape qui n'appartient à aucun workflow publié", async () => {
    const app = await appWith({ provider: new RogueProvider() });
    const token = await tokenFor(app, USERS.marie);

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}` },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_INVENTED_999' },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().details.rule).toBe('R1');
    await app.close();
  });
});

describe('R2 — Pas de seuil inventé', () => {
  it('remplace toute valeur numérique absente de la base par le texte de substitution', async () => {
    const app = await appWith({ provider: new RogueProvider() });
    const token = await tokenFor(app, USERS.claire);

    const french = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}`, 'accept-language': 'fr' },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });

    const guidance = french.json().guidance;
    expect(guidance.microSteps[0].guidance).toContain('À confirmer par le responsable');
    expect(guidance.microSteps[0].guidance).not.toContain('9 °C');

    const violation = guidance.ruleViolations.find((item: { rule: string }) => item.rule === 'R2');
    expect(violation.detail).toContain('9');
    expect(violation.remediation).toContain('À confirmer par le responsable');

    const english = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}`, 'accept-language': 'en' },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });
    expect(english.json().guidance.microSteps[0].guidance).toContain(
      'To be confirmed by the manager',
    );
    await app.close();
  });
});

describe('R3 — Source obligatoire', () => {
  it('écarte les sources hors périmètre et signale « Source manquante »', async () => {
    const app = await appWith({ provider: new RogueProvider() });
    const token = await tokenFor(app, USERS.claire);

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}` },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });

    const body = response.json();
    expect(body.sources).toEqual([]);
    expect(body.sourceMissing).toBe(true);
    // Le pré-remplissage proposé hors périmètre est neutralisé.
    expect(body.guidance.microSteps[0].prefillSource).toBeNull();
    expect(
      body.guidance.ruleViolations.some((item: { rule: string }) => item.rule === 'R3'),
    ).toBe(true);
    await app.close();
  });
});

describe('R4 — Humain dans la boucle', () => {
  it('garde la décomposition en brouillon jusqu’à validation par le responsable qualité', async () => {
    const app = await appWith({ provider: new RogueProvider() });
    const marieToken = await tokenFor(app, USERS.marie);
    const claireToken = await tokenFor(app, USERS.claire);
    const payload = { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' };

    // L'employée ne voit pas le brouillon : elle reçoit le mode dégradé.
    const employeeView = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${marieToken}` },
      payload,
    });
    expect(employeeView.json().guidance.status).toBe('validated');
    expect(employeeView.json().guidance.degraded).toBe(true);
    expect(employeeView.json().guidance.microSteps).toEqual([]);

    // Le responsable qualité voit le brouillon et peut le valider.
    const managerView = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${claireToken}` },
      payload,
    });
    expect(managerView.json().guidance.status).toBe('draft');

    const validated = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance/validate',
      headers: { authorization: `Bearer ${claireToken}` },
      payload,
    });
    expect(validated.json().guidance.status).toBe('validated');

    // Une fois validée, l'employée reçoit le guidage enrichi.
    const afterValidation = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${marieToken}` },
      payload,
    });
    expect(afterValidation.json().guidance.status).toBe('validated');
    expect(afterValidation.json().guidance.microSteps.length).toBeGreaterThan(0);
    await app.close();
  });

  it('réserve la validation aux rôles de supervision', async () => {
    const app = await appWith({ provider: new RogueProvider() });
    const marieToken = await tokenFor(app, USERS.marie);

    const refused = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance/validate',
      headers: { authorization: `Bearer ${marieToken}` },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('ERR_FORBIDDEN_ROLE');
    await app.close();
  });
});

describe('R5 — Traçabilité', () => {
  it('journalise chaque interaction avec ses empreintes et sa latence', async () => {
    const app = await appWith({ provider: new RogueProvider() });
    const token = await tokenFor(app, USERS.claire);

    await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}`, 'accept-language': 'en' },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });

    const log = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/interactions',
      headers: { authorization: `Bearer ${token}` },
    });

    const entry = log.json().interactions[0];
    expect(entry.provider).toBe('rogue');
    expect(entry.model).toBe('rogue-v1');
    expect(entry.locale).toBe('en');
    expect(entry.promptHash).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.contextHash).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.responseHash).toMatch(/^[0-9a-f]{64}$/);
    expect(entry.latencyMs).toBeGreaterThanOrEqual(0);
    expect(entry.ruleViolations.length).toBeGreaterThan(0);
    await app.close();
  });
});

describe('R6 — Repli', () => {
  it('bascule sur le guidage statique lorsque le fournisseur échoue', async () => {
    const app = await appWith({ provider: new FailingProvider() });
    const token = await tokenFor(app, USERS.marie);

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}` },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });

    expect(response.statusCode).toBe(200);
    const guidance = response.json().guidance;
    expect(guidance.degraded).toBe(true);
    // Le repli reste utile : il cite les seuils enregistrés en base.
    expect(guidance.microSteps.length).toBeGreaterThan(0);
    expect(response.json().sources).toContain('control_thresholds');
    await app.close();
  });

  it('abandonne le fournisseur au-delà du délai configuré', async () => {
    const app = await appWith({ provider: new SlowProvider() });
    const token = await tokenFor(app, USERS.marie);

    const startedAt = Date.now();
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: { authorization: `Bearer ${token}` },
      payload: { actionId: SEEDED.productionControlDemo, stepId: 'ST_PROD_001_02' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().guidance.degraded).toBe(true);
    // Le délai configuré dans ce test est de 50 ms : la réponse ne doit pas
    // attendre le fournisseur lent.
    expect(Date.now() - startedAt).toBeLessThan(5_000);
    await app.close();
  });
});
