import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { negotiateLocale } from '@cep/shared';
import { SEEDED, USERS, authHeaders, createTestApp, login } from './helpers.js';

/**
 * Internationalisation — chaque libellé destiné à un humain existe en français
 * et en anglais, et l'API restitue la langue négociée pour la requête.
 */

let app: FastifyInstance;

beforeAll(async () => {
  app = await createTestApp();
});

afterAll(async () => {
  await app.close();
});

describe('Négociation de langue', () => {
  it('lit l’en-tête Accept-Language en respectant les facteurs de qualité', () => {
    expect(negotiateLocale('en-GB,en;q=0.9,fr;q=0.8')).toBe('en');
    expect(negotiateLocale('fr-CA,fr;q=0.9,en;q=0.7')).toBe('fr');
    expect(negotiateLocale('de-DE,de;q=0.9')).toBe('fr'); // repli sur la langue par défaut
    expect(negotiateLocale(null)).toBe('fr');
  });

  it('donne la priorité au paramètre explicite', () => {
    expect(negotiateLocale('fr', 'en')).toBe('en');
    expect(negotiateLocale('en', 'fr')).toBe('fr');
    expect(negotiateLocale('en', 'de')).toBe('en'); // valeur inconnue ignorée
  });

  it('annonce la langue servie dans les en-têtes de réponse', async () => {
    const marie = await login(app, USERS.marie);
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/actions/assigned',
      headers: authHeaders(marie, 'en'),
    });
    expect(response.headers['content-language']).toBe('en');
    expect(response.headers['vary']).toContain('Accept-Language');
  });
});

describe('Messages d’erreur bilingues', () => {
  it('restitue le catalogue Annexe C dans la langue demandée', async () => {
    const pierre = await login(app, USERS.pierre);

    const french = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${SEEDED.contextAnalysisDemo}`,
      headers: authHeaders(pierre, 'fr'),
    });
    expect(french.statusCode).toBe(403);
    expect(french.json().code).toBe('ERR_TENANT_ISOLATION');
    expect(french.json().message).toBe('Accès non autorisé');
    expect(french.json().context).toBe("Tentative d'accès inter-tenant");

    const english = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${SEEDED.contextAnalysisDemo}`,
      headers: authHeaders(pierre, 'en'),
    });
    expect(english.statusCode).toBe(403);
    expect(english.json().code).toBe('ERR_TENANT_ISOLATION');
    expect(english.json().message).toBe('Access denied');
    expect(english.json().context).toBe('Cross-tenant access attempt');
  });

  it('localise aussi le détail des garde-fous', async () => {
    const paul = await login(app, USERS.paul);
    const actionId = SEEDED.riskDemo;

    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/start`,
      headers: authHeaders(paul),
    });

    // Score au-dessus du seuil de traitement, sans justification suffisante.
    const refused = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_RISK_001_02/submit`,
      headers: authHeaders(paul, 'en'),
      payload: { value: '20', justification: 'too short' },
    });

    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('ERR_GUARDRAIL_VIOLATION');
    expect(refused.json().message).toBe('Value out of range — Action blocked');
    expect(refused.json().details.messages[0]).toContain('treatment threshold');
  });
});

describe('Référentiels et workflows bilingues', () => {
  it('sert les titres de workflow dans les deux langues', async () => {
    const claire = await login(app, USERS.claire);

    const french = await app.inject({
      method: 'GET',
      url: '/api/v1/workflows',
      headers: authHeaders(claire, 'fr'),
    });
    const english = await app.inject({
      method: 'GET',
      url: '/api/v1/workflows',
      headers: authHeaders(claire, 'en'),
    });

    const frenchContext = french
      .json()
      .workflows.find((workflow: { id: string }) => workflow.id === 'WF_CONTEXT_ANALYSIS');
    const englishContext = english
      .json()
      .workflows.find((workflow: { id: string }) => workflow.id === 'WF_CONTEXT_ANALYSIS');

    expect(frenchContext.name).toBe('Analyse du contexte organisationnel');
    expect(englishContext.name).toBe('Organisational context analysis');

    // La couverture des clauses est également traduite.
    const frenchClause = french
      .json()
      .clauseCoverage.find((entry: { clause: string }) => entry.clause === '8.7');
    const englishClause = english
      .json()
      .clauseCoverage.find((entry: { clause: string }) => entry.clause === '8.7');
    expect(frenchClause.title).toBe('Maîtrise des sorties non conformes');
    expect(englishClause.title).toBe('Control of nonconforming outputs');
  });

  it('sert le catalogue des types d’étapes (Annexe B) dans les deux langues', async () => {
    const claire = await login(app, USERS.claire);

    const french = await app.inject({
      method: 'GET',
      url: '/api/v1/reference/step-types',
      headers: authHeaders(claire, 'fr'),
    });
    const english = await app.inject({
      method: 'GET',
      url: '/api/v1/reference/step-types',
      headers: authHeaders(claire, 'en'),
    });

    expect(french.json().stepTypes.photo.usage).toBe('Photo terrain');
    expect(english.json().stepTypes.photo.usage).toBe('Field photo');
  });

  it('sert les étapes d’une action dans la langue demandée', async () => {
    const marie = await login(app, USERS.marie);
    const actionId = SEEDED.productionControlDemo;

    const french = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${actionId}`,
      headers: authHeaders(marie, 'fr'),
    });
    const english = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${actionId}`,
      headers: authHeaders(marie, 'en'),
    });

    expect(french.json().action.title).toBe('Réaliser le contrôle en cours de production');
    expect(english.json().action.title).toBe('Perform the in-process production control');

    const frenchStep = french.json().definition.steps[1];
    const englishStep = english.json().definition.steps[1];
    expect(frenchStep.title).toBe('Relever le paramètre critique du procédé');
    expect(englishStep.title).toBe('Record the critical process parameter');
    expect(frenchStep.choiceLabels ?? null).toBe(null);
  });

  it('traduit les libellés des options de choix', async () => {
    const paul = await login(app, USERS.paul);
    const actionId = SEEDED.contextAnalysisDemo;

    const french = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${actionId}`,
      headers: authHeaders(paul, 'fr'),
    });
    const english = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${actionId}`,
      headers: authHeaders(paul, 'en'),
    });

    const frenchClimate = french
      .json()
      .definition.steps.find((step: { stepId: string }) => step.stepId === 'ST_CTX_001_03');
    const englishClimate = english
      .json()
      .definition.steps.find((step: { stepId: string }) => step.stepId === 'ST_CTX_001_03');

    expect(frenchClimate.choiceLabels.non_pertinent).toBe('Non pertinent');
    expect(englishClimate.choiceLabels.non_pertinent).toBe('Not relevant');
    // Les codes machine, eux, ne sont jamais traduits.
    expect(frenchClimate.choices).toEqual(englishClimate.choices);
  });
});

describe('Guidage IA bilingue', () => {
  it('rédige le guidage dans la langue de l’employé', async () => {
    const marie = await login(app, USERS.marie);
    const actionId = SEEDED.productionControlDemo;

    const french = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: authHeaders(marie, 'fr'),
      payload: { actionId, stepId: 'ST_PROD_001_02' },
    });
    const english = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: authHeaders(marie, 'en'),
      payload: { actionId, stepId: 'ST_PROD_001_02' },
    });

    expect(french.json().guidance.locale).toBe('fr');
    expect(english.json().guidance.locale).toBe('en');

    expect(french.json().guidance.title).toBe('Relever le paramètre critique du procédé');
    expect(english.json().guidance.title).toBe('Record the critical process parameter');

    const frenchThresholds = french
      .json()
      .microSteps.find((step: { prefillSource: string | null }) => step.prefillSource === 'control_thresholds');
    const englishThresholds = english
      .json()
      .microSteps.find((step: { prefillSource: string | null }) => step.prefillSource === 'control_thresholds');

    expect(frenchThresholds.guidance).toContain('Valeurs de référence');
    expect(englishThresholds.guidance).toContain('Reference values');

    // Les mêmes seuils, issus de la base, sont cités dans les deux langues (R2),
    // avec un libellé de borne traduit.
    expect(frenchThresholds.guidance).toContain('maximum = 4');
    expect(englishThresholds.guidance).toContain('maximum = 4');
    expect(frenchThresholds.guidance).toContain('cible = 3');
    expect(englishThresholds.guidance).toContain('target = 3');
  });

  it('sert le contexte tenant traduit dans les micro-étapes', async () => {
    const marie = await login(app, USERS.marie);
    const actionId = SEEDED.productionControlDemo;

    const english = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers: authHeaders(marie, 'en'),
      payload: { actionId, stepId: 'ST_PROD_001_01' },
    });

    const batchStep = english
      .json()
      .microSteps.find((step: { prefillSource: string | null }) => step.prefillSource === 'batch_history');
    expect(batchStep.guidance).toContain('Last batch conforming');
  });
});

describe('Préparation à l’audit', () => {
  it('couvre les 28 clauses et distingue la provenance de chaque ligne', async () => {
    const claire = await login(app, USERS.claire);

    const french = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/audit-readiness',
      headers: authHeaders(claire, 'fr'),
    });
    const english = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/audit-readiness',
      headers: authHeaders(claire, 'en'),
    });

    const rows = french.json().rows;
    expect(rows.length).toBe(28);
    // Chaque clause dispose désormais d'un workflow publié.
    expect(rows.every((row: { workflowId: string | null }) => row.workflowId !== null)).toBe(true);
    expect(rows.some((row: { status: string }) => row.status === 'no_workflow')).toBe(false);

    // Les lignes de l'Annexe A restent identifiées comme telles.
    const matrixRow = rows.find((row: { clause: string }) => row.clause === '8.5');
    expect(matrixRow.source).toBe('evidence_matrix');
    const derivedRow = rows.find((row: { clause: string }) => row.clause === '7.4');
    expect(derivedRow.source).toBe('workflow');

    // Les attentes déduites d'un workflow sont elles aussi bilingues.
    const frenchDerived = rows.find((row: { clause: string }) => row.clause === '7.4');
    const englishDerived = english
      .json()
      .rows.find((row: { clause: string }) => row.clause === '7.4');
    expect(frenchDerived.operationalRequirement).toBe('Communication');
    expect(englishDerived.operationalRequirement).toBe('Communication');
    expect(frenchDerived.frequency).toBe('Trimestrielle');
    expect(englishDerived.frequency).toBe('Quarterly');
  });
});
