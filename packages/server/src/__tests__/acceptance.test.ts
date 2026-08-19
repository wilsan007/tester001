import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SEEDED, USERS, authHeaders, createTestApp, login, registerFile } from './helpers.js';

/**
 * Tests obligatoires avant merge — §7.4 de la spécification.
 * Mandatory pre-merge tests — §7.4 of the specification.
 *
 * Les cinq scénarios sont repris à l'identique, dans l'ordre de la spécification.
 */

let app: FastifyInstance;

beforeAll(async () => {
  app = await createTestApp();
});

afterAll(async () => {
  await app.close();
});

describe('Scénario 1 — Employé exécute un contrôle qualité guidé', () => {
  it("génère un guidage IA sourcé, produit des preuves avec checksum et soumet l'action", async () => {
    const marie = await login(app, USERS.marie);
    const headers = authHeaders(marie);
    const actionId = SEEDED.productionControlDemo;

    // Étant donné qu'une action « Contrôle en cours de production » lui est assignée
    const assigned = await app.inject({
      method: 'GET',
      url: '/api/v1/actions/assigned',
      headers,
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json().actions.map((action: { id: string }) => action.id)).toContain(actionId);

    // Quand elle démarre l'action
    const started = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/start`,
      headers,
    });
    expect(started.statusCode).toBe(200);
    expect(started.json().action.status).toBe('in_progress');

    // Alors l'IA génère un guidage structuré avec les étapes décomposées
    const guidance = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/guidance',
      headers,
      payload: { actionId, stepId: 'ST_PROD_001_02' },
    });
    expect(guidance.statusCode).toBe(200);
    const guidanceBody = guidance.json();
    expect(guidanceBody.microSteps.length).toBeGreaterThan(0);

    // Et les étapes contiennent des références aux sources internes
    expect(guidanceBody.sources.length).toBeGreaterThan(0);
    expect(guidanceBody.sourceMissing).toBe(false);

    // Les seuils cités proviennent de la table des contrôles, pas du modèle
    const thresholdStep = guidanceBody.microSteps.find(
      (step: { prefillSource: string | null }) => step.prefillSource === 'control_thresholds',
    );
    expect(thresholdStep.guidance).toContain('4');

    // Quand elle saisit les valeurs dans les limites configurées
    const scan = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_01/submit`,
      headers,
      payload: { value: 'LOT-240118' },
    });
    expect(scan.statusCode).toBe(200);

    const temperature = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_02/submit`,
      headers,
      payload: { value: '3.2' },
    });
    expect(temperature.statusCode).toBe(200);
    expect(temperature.json().blocked).toBe(false);

    // Alors une preuve est créée avec checksum
    const evidence = temperature.json().evidence;
    expect(evidence.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(evidence.retainUntil).toBeTruthy();

    // Et elle joint une photo
    const fileId = await registerFile(app, marie, 'photos/controle-ligne-1.jpg');
    const photo = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_03/submit`,
      headers,
      payload: { fileId },
    });
    expect(photo.statusCode).toBe(200);
    expect(photo.json().evidence.evidenceType).toBe('photo');

    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_04/submit`,
      headers,
      payload: { value: 'LOT-PROD-240118 / matières : LOT-240118' },
    });

    // Et elle soumet l'action → l'action passe au statut « submitted »
    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/submit`,
      headers,
    });
    expect(submitted.statusCode).toBe(200);
    expect(submitted.json().action.status).toBe('submitted');

    // Et un audit log est créé
    const claire = await login(app, USERS.claire);
    const auditLog = await app.inject({
      method: 'GET',
      url: `/api/v1/audit-log?objectId=${actionId}`,
      headers: authHeaders(claire),
    });
    expect(auditLog.statusCode).toBe(200);
    const eventTypes = auditLog
      .json()
      .entries.map((entry: { eventType: string }) => entry.eventType);
    expect(eventTypes).toContain('action.started');
    expect(eventTypes).toContain('action.step_submitted');
    expect(eventTypes).toContain('action.submitted');

    // La chaîne de traçabilité répond aux questions du §6.3
    const trace = await app.inject({
      method: 'GET',
      url: `/api/v1/evidence/${evidence.id}/trace`,
      headers,
    });
    expect(trace.statusCode).toBe(200);
    const { trace: chain } = trace.json();
    expect(chain.who.userId).toBe(marie.userId);
    expect(chain.what.actionId).toBe(actionId);
    expect(chain.why.clause).toBe('8.5');
    expect(chain.whichVersion.workflowVersion).toBe(1);
    expect(chain.whichEvidence.checksum).toBe(evidence.checksum);
  });
});

describe('Scénario 2 — Valeur hors limite déclenche un guardrail', () => {
  it('bloque l’action, crée automatiquement une NC et notifie le responsable qualité', async () => {
    const marie = await login(app, USERS.marie);
    const headers = authHeaders(marie);
    // Action NC assignée à Marie, réutilisée ici pour disposer d'une action fraîche.
    const actionId = SEEDED.productionControlBeta;

    // On travaille sur l'action de production du tenant Demo, encore vierge :
    // une seconde exécution est démarrée sur l'action d'analyse de contexte.
    const pierre = await login(app, USERS.pierre);
    const pierreHeaders = authHeaders(pierre);

    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/start`,
      headers: pierreHeaders,
    });

    // Étant donné que le contrôle a un maximum configuré à 4 °C,
    // quand l'employé saisit 7 °C
    const outOfRange = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_02/submit`,
      headers: pierreHeaders,
      payload: { value: '7' },
    });
    expect(outOfRange.statusCode).toBe(200);
    const result = outOfRange.json();

    // Alors le guardrail « PARAM_ABOVE_MAX » est déclenché
    expect(result.triggeredGuardrails).toContain('PARAM_ABOVE_MAX');

    // Et l'action est bloquée
    expect(result.blocked).toBe(true);
    expect(result.action.status).toBe('blocked');

    // Et une non-conformité est créée automatiquement
    expect(result.createdNonConformityId).toBeTruthy();

    const nonConformities = await app.inject({
      method: 'GET',
      url: '/api/v1/nonconformities',
      headers: pierreHeaders,
    });
    const created = nonConformities
      .json()
      .nonconformities.find((nc: { id: string }) => nc.id === result.createdNonConformityId);
    expect(created.severity).toBe('critical');
    expect(created.autoCreatedByGuardrail).toBe('PARAM_ABOVE_MAX');

    // Et le Quality Manager est notifié
    expect(created.qualityManagerNotifiedAt).toBeTruthy();

    // Et l'employé ne peut pas soumettre l'action sans traiter l'exception
    const submission = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/submit`,
      headers: pierreHeaders,
    });
    expect(submission.statusCode).toBe(422);
    expect(submission.json().code).toBe('ERR_GUARDRAIL_VIOLATION');

    // Marie n'est pas concernée par cette action d'un autre tenant.
    const foreign = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${actionId}`,
      headers,
    });
    expect(foreign.statusCode).toBe(403);
  });
});

describe('Scénario 3 — Tentative d’accès inter-tenant', () => {
  it('renvoie 403 et journalise l’événement dans security_alert', async () => {
    const pierre = await login(app, USERS.pierre);

    // Étant donné que Pierre appartient au tenant Beta,
    // quand il tente d'accéder à une action du tenant Demo
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${SEEDED.contextAnalysisDemo}`,
      headers: authHeaders(pierre),
    });

    // Alors il reçoit une erreur 403
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('ERR_TENANT_ISOLATION');

    // Et l'événement est logué dans la table security_alert
    const alerts = app.services.store.securityAlerts.filter(
      (alert) => alert.objectId === SEEDED.contextAnalysisDemo,
    );
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]!.alertType).toBe('cross_tenant_access');
    expect(alerts[0]!.userId).toBe(pierre.userId);
    expect(alerts[0]!.userTenantId).toBe(pierre.tenantId);
    expect(alerts[0]!.targetTenantId).not.toBe(pierre.tenantId);
  });
});

describe('Scénario 4 — Clôture CAPA sans vérification d’efficacité', () => {
  it('refuse la clôture et exige la vérification d’efficacité', async () => {
    const claire = await login(app, USERS.claire);
    const headers = authHeaders(claire);

    // Étant donné une non-conformité critique et sa CAPA
    const nonConformity = await app.inject({
      method: 'POST',
      url: '/api/v1/nonconformities',
      headers,
      payload: {
        clause: '10.2',
        title: { fr: 'Écart de température répétitif', en: 'Repeated temperature deviation' },
        description: {
          fr: 'Trois dépassements du seuil constatés sur le même équipement.',
          en: 'Three threshold exceedances recorded on the same equipment.',
        },
        severity: 'critical',
      },
    });
    expect(nonConformity.statusCode).toBe(201);
    const ncId = nonConformity.json().nonconformity.id;

    const capaResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/nonconformities/${ncId}/capa`,
      headers,
      payload: { immediateReaction: 'Arrêt de la ligne et tri du stock.' },
    });
    expect(capaResponse.statusCode).toBe(201);
    const capaId = capaResponse.json().capa.id;

    await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/root-cause`,
      headers,
      payload: {
        rootCause: "Sonde de régulation dérivée, non incluse au plan d'étalonnage.",
        method: '5_why',
        correctiveAction: "Ajouter la sonde au plan d'étalonnage annuel et vérifier trimestriellement.",
      },
    });

    // Et que l'action corrective est marquée « implémentée »
    const implemented = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/implemented`,
      headers,
      payload: { effectivenessIndicator: 'Nombre de dépassements mensuels', effectivenessBaseline: 3 },
    });
    expect(implemented.json().capa.status).toBe('implemented');

    // Quand le responsable tente de clôturer la CAPA
    const refused = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/close`,
      headers,
    });

    // Alors le système refuse la clôture
    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('ERR_EFFECTIVENESS_REQUIRED');
    expect(refused.json().message).toBe("Vérification d'efficacité requise avant clôture");

    // Et crée une action « Effectiveness Check » avec échéance configurée
    expect(refused.json().details.requiredAction).toBe('Effectiveness Check');
    expect(refused.json().details.waitMonths).toBe(3);
    expect(refused.json().details.effectivenessDueAt).toBeTruthy();

    // Un refus ne modifie pas l'état de la CAPA : elle reste implémentée, en
    // attente de la vérification.
    const capas = await app.inject({ method: 'GET', url: '/api/v1/capa', headers });
    const capa = capas.json().capas.find((item: { id: string }) => item.id === capaId);
    expect(capa.status).toBe('implemented');

    // Le délai d'attente configuré n'étant pas écoulé, une vérification
    // immédiate sans justification est refusée.
    const tooEarly = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/effectiveness-check`,
      headers,
      payload: { currentValue: 0, verdict: 'effective' },
    });
    expect(tooEarly.statusCode).toBe(409);
    expect(tooEarly.json().code).toBe('ERR_INVALID_STATE');

    // Motivée, elle est acceptée et la clôture devient possible.
    const verified = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/effectiveness-check`,
      headers,
      payload: {
        currentValue: 0,
        verdict: 'effective',
        earlyCheckJustification:
          "Équipement remplacé et sonde réétalonnée : trois mois de relevés quotidiens sans dépassement rendent la mesure concluante dès maintenant.",
      },
    });
    expect(verified.statusCode).toBe(200);

    const closed = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/close`,
      headers,
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json().capa.status).toBe('closed');
  });

  it('rouvre la CAPA lorsque l’efficacité n’est pas démontrée', async () => {
    const claire = await login(app, USERS.claire);
    const headers = authHeaders(claire);

    const ncId = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/nonconformities',
        headers,
        payload: {
          clause: '10.2',
          title: { fr: 'Étiquetage illisible', en: 'Unreadable labelling' },
          description: { fr: 'Étiquettes effacées après lavage.', en: 'Labels erased after washing.' },
          severity: 'major',
        },
      })
    ).json().nonconformity.id;

    const capaId = (
      await app.inject({
        method: 'POST',
        url: `/api/v1/nonconformities/${ncId}/capa`,
        headers,
        payload: {},
      })
    ).json().capa.id;

    // Le cycle est linéaire : on ne déclare pas inefficace une action qui n'a
    // été ni planifiée ni implémentée.
    const premature = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/effectiveness-check`,
      headers,
      payload: { currentValue: 4, verdict: 'not_effective' },
    });
    expect(premature.statusCode).toBe(409);
    expect(premature.json().code).toBe('ERR_INVALID_STATE');

    await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/root-cause`,
      headers,
      payload: {
        rootCause: 'Encre de marquage non résistante au lavage du bac.',
        method: 'ishikawa',
        correctiveAction: "Changer d'encre et vérifier la tenue après trois cycles de lavage.",
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/implemented`,
      headers,
      payload: { effectivenessIndicator: 'Étiquettes illisibles par mois', effectivenessBaseline: 6 },
    });

    const reopened = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/effectiveness-check`,
      headers,
      payload: {
        currentValue: 4,
        verdict: 'not_effective',
        earlyCheckJustification:
          "Deux occurrences constatées dès la première semaine : l'inefficacité est établie sans attendre la fin du délai.",
      },
    });
    expect(reopened.json().capa.status).toBe('reopened');

    const stillRefused = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/close`,
      headers,
    });
    expect(stillRefused.statusCode).toBe(422);
    expect(stillRefused.json().code).toBe('ERR_EFFECTIVENESS_REQUIRED');
  });
});

describe('Scénario 5 — Approbation par l’exécutant interdite', () => {
  it('refuse avec ERR_SEGREGATION_OF_DUTIES et laisse l’action en « submitted »', async () => {
    const paul = await login(app, USERS.paul);
    const headers = authHeaders(paul);
    const actionId = SEEDED.contextAnalysisDemo;

    await app.inject({ method: 'POST', url: `/api/v1/actions/${actionId}/start`, headers });

    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_CTX_001_01/submit`,
      headers,
      payload: {
        value:
          "Culture qualité mature sur le site, encadrement de proximité présent, deux postes critiques sans doublure identifiés.",
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_CTX_001_02/submit`,
      headers,
      payload: {
        value:
          "Pression réglementaire sur l'étiquetage export, tension sur les délais en grande distribution, aléas climatiques sur l'approvisionnement.",
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_CTX_001_03/submit`,
      headers,
      payload: { value: 'pertinent' },
    });

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/submit`,
      headers,
    });
    expect(submitted.json().action.status).toBe('submitted');

    // Quand Paul tente d'approuver sa propre action
    const refused = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/approve`,
      headers,
      payload: { decision: 'approuve' },
    });

    // Alors le système refuse avec le code ERR_SEGREGATION_OF_DUTIES
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('ERR_SEGREGATION_OF_DUTIES');

    // Et l'action reste au statut « submitted »
    const reloaded = await app.inject({
      method: 'GET',
      url: `/api/v1/actions/${actionId}`,
      headers,
    });
    expect(reloaded.json().action.status).toBe('submitted');

    // Le responsable qualité, lui, peut approuver.
    const claire = await login(app, USERS.claire);
    const approved = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/approve`,
      headers: authHeaders(claire),
      payload: { decision: 'approuve', comment: 'Analyse conforme aux attentes.' },
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json().action.status).toBe('approved');
  });
});
