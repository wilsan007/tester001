import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { SEEDED, USERS, authHeaders, createTestApp, login, registerFile } from './helpers.js';

/**
 * Cohérence de la logique métier.
 * Business logic consistency.
 *
 * Chaque test correspond à un défaut identifié lors de la revue de fond :
 * autorisations, machine à états, suppression, traçabilité, intégrité.
 */

let app: FastifyInstance;

beforeAll(async () => {
  app = await createTestApp();
});

afterAll(async () => {
  await app.close();
});

/** Amène une action jusqu'à un premier relevé conforme, et rend la preuve créée. */
async function captureTemperatureEvidence(): Promise<{ evidenceId: string; actionId: string }> {
  const marie = await login(app, USERS.marie);
  const headers = authHeaders(marie);
  const actionId = SEEDED.productionControlDemo;

  await app.inject({ method: 'POST', url: `/api/v1/actions/${actionId}/start`, headers });
  const submitted = await app.inject({
    method: 'POST',
    url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_02/submit`,
    headers,
    payload: { value: '3.1' },
  });
  return { evidenceId: submitted.json().evidence.id, actionId };
}

describe('Autorisations sur les preuves', () => {
  it('interdit à un employé de lire une preuve qui n’est pas la sienne', async () => {
    const { evidenceId } = await captureTemperatureEvidence();
    // Paul est process_owner : ni superviseur, ni assigné à cette action.
    const paul = await login(app, USERS.paul);

    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/evidence/${evidenceId}`,
      headers: authHeaders(paul),
    });
    expect(read.statusCode).toBe(403);
    expect(read.json().code).toBe('ERR_FORBIDDEN_ROLE');

    // La chaîne de traçabilité est protégée par la même règle.
    const trace = await app.inject({
      method: 'GET',
      url: `/api/v1/evidence/${evidenceId}/trace`,
      headers: authHeaders(paul),
    });
    expect(trace.statusCode).toBe(403);
  });

  it('laisse l’auteur et la supervision lire la preuve', async () => {
    const { evidenceId } = await captureTemperatureEvidence();
    const marie = await login(app, USERS.marie);
    const claire = await login(app, USERS.claire);

    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/evidence/${evidenceId}`,
        headers: authHeaders(marie),
      })).statusCode,
    ).toBe(200);

    expect(
      (await app.inject({
        method: 'GET',
        url: `/api/v1/evidence/${evidenceId}`,
        headers: authHeaders(claire),
      })).statusCode,
    ).toBe(200);
  });

  it('réserve la validation d’une preuve à la supervision', async () => {
    const { evidenceId } = await captureTemperatureEvidence();
    const marie = await login(app, USERS.marie);
    const claire = await login(app, USERS.claire);

    const refused = await app.inject({
      method: 'POST',
      url: `/api/v1/evidence/${evidenceId}/validate`,
      headers: authHeaders(marie),
    });
    expect(refused.statusCode).toBe(403);

    const accepted = await app.inject({
      method: 'POST',
      url: `/api/v1/evidence/${evidenceId}/validate`,
      headers: authHeaders(claire),
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().evidence.status).toBe('validated');
    expect(accepted.json().evidence.validatedBy).toBe(claire.userId);
  });
});

describe('Suppression logique des preuves', () => {
  it('refuse la suppression à un employé et exige un motif de la supervision', async () => {
    const { evidenceId } = await captureTemperatureEvidence();
    const marie = await login(app, USERS.marie);
    const claire = await login(app, USERS.claire);

    const byEmployee = await app.inject({
      method: 'DELETE',
      url: `/api/v1/evidence/${evidenceId}`,
      headers: authHeaders(marie),
      payload: { reason: 'Motif suffisamment long pour passer la validation.' },
    });
    expect(byEmployee.statusCode).toBe(403);

    const withoutReason = await app.inject({
      method: 'DELETE',
      url: `/api/v1/evidence/${evidenceId}`,
      headers: authHeaders(claire),
      payload: { reason: 'trop court' },
    });
    expect(withoutReason.statusCode).toBe(400);
  });

  it('conserve la preuve supprimée, son auteur et son motif, mais la retire des lectures', async () => {
    const { evidenceId } = await captureTemperatureEvidence();
    const claire = await login(app, USERS.claire);
    const headers = authHeaders(claire);
    const reason = 'Preuve rattachée au mauvais lot lors de la saisie initiale.';

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/evidence/${evidenceId}`,
      headers,
      payload: { reason },
    });
    expect(deleted.statusCode).toBe(200);
    expect(deleted.json().evidence.deletedBy).toBe(claire.userId);
    expect(deleted.json().evidence.deletionReason).toBe(reason);
    // L'empreinte est conservée : l'auditeur voit que la preuve a existé.
    expect(deleted.json().evidence.checksum).toMatch(/^[0-9a-f]{64}$/);

    // Elle n'est plus servie par les lectures métier.
    const reread = await app.inject({
      method: 'GET',
      url: `/api/v1/evidence/${evidenceId}`,
      headers,
    });
    expect(reread.statusCode).toBe(404);

    // Le journal d'audit conserve le motif et l'état avant / après.
    const auditLog = await app.inject({
      method: 'GET',
      url: `/api/v1/audit-log?objectId=${evidenceId}`,
      headers,
    });
    const entry = auditLog
      .json()
      .entries.find((item: { eventType: string }) => item.eventType === 'evidence.soft_deleted');
    expect(entry.reason).toBe(reason);
    expect(entry.before.deletedAt).toBeNull();
    expect(entry.after.deletedBy).toBe(claire.userId);
  });
});

describe('Cohérence de l’action bloquée', () => {
  it('refuse la poursuite des autres étapes tant que le blocage n’est pas levé', async () => {
    const pierre = await login(app, USERS.pierre);
    const headers = authHeaders(pierre);
    const actionId = SEEDED.productionControlBeta;

    await app.inject({ method: 'POST', url: `/api/v1/actions/${actionId}/start`, headers });
    const blocked = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_02/submit`,
      headers,
      payload: { value: '9' },
    });
    expect(blocked.json().blocked).toBe(true);

    // Une autre étape est refusée : poursuivre reviendrait à contourner le blocage.
    const otherStep = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_01/submit`,
      headers,
      payload: { value: 'LOT-240119' },
    });
    expect(otherStep.statusCode).toBe(422);
    expect(otherStep.json().code).toBe('ERR_GUARDRAIL_VIOLATION');
    expect(otherStep.json().details.blockingStepIds).toContain('ST_PROD_001_02');
  });

  it('lève le blocage lorsque la valeur fautive est corrigée', async () => {
    const pierre = await login(app, USERS.pierre);
    const headers = authHeaders(pierre);
    const actionId = SEEDED.productionControlBeta;

    // L'étape en cause reste modifiable : c'est le seul chemin de correction.
    const corrected = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_02/submit`,
      headers,
      payload: { value: '3.4' },
    });
    expect(corrected.statusCode).toBe(200);
    expect(corrected.json().blocked).toBe(false);
    expect(corrected.json().action.status).toBe('in_progress');
    expect(corrected.json().action.blockedReason).toBeNull();

    // Les autres étapes redeviennent accessibles.
    const otherStep = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_01/submit`,
      headers,
      payload: { value: 'LOT-240119' },
    });
    expect(otherStep.statusCode).toBe(200);
  });
});

describe('Cycle CAPA', () => {
  async function openNonConformity(headers: Record<string, string>): Promise<string> {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/nonconformities',
      headers,
      payload: {
        clause: '10.2',
        title: { fr: 'Écart de test', en: 'Test deviation' },
        description: { fr: 'Non-conformité créée pour le test.', en: 'Nonconformity created for the test.' },
        severity: 'major',
      },
    });
    return response.json().nonconformity.id;
  }

  it('réserve les opérations CAPA à la supervision', async () => {
    const claire = await login(app, USERS.claire);
    const marie = await login(app, USERS.marie);
    const ncId = await openNonConformity(authHeaders(claire));

    // Un employé peut signaler une non-conformité…
    const reported = await app.inject({
      method: 'POST',
      url: '/api/v1/nonconformities',
      headers: authHeaders(marie),
      payload: {
        clause: '8.7',
        title: { fr: 'Signalement terrain', en: 'Field report' },
        description: { fr: 'Anomalie constatée sur la ligne.', en: 'Anomaly observed on the line.' },
        severity: 'minor',
      },
    });
    expect(reported.statusCode).toBe(201);

    // …mais pas ouvrir l'action corrective.
    const refused = await app.inject({
      method: 'POST',
      url: `/api/v1/nonconformities/${ncId}/capa`,
      headers: authHeaders(marie),
      payload: {},
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().code).toBe('ERR_FORBIDDEN_ROLE');
  });

  it('interdit deux actions correctives vivantes sur la même non-conformité', async () => {
    const claire = await login(app, USERS.claire);
    const headers = authHeaders(claire);
    const ncId = await openNonConformity(headers);

    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/nonconformities/${ncId}/capa`,
      headers,
      payload: {},
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/nonconformities/${ncId}/capa`,
      headers,
      payload: {},
    });
    expect(second.statusCode).toBe(409);
    expect(second.json().code).toBe('ERR_INVALID_STATE');
  });

  it('impose l’ordre du cycle : implémentation avant vérification', async () => {
    const claire = await login(app, USERS.claire);
    const headers = authHeaders(claire);
    const ncId = await openNonConformity(headers);
    const capaId = (
      await app.inject({
        method: 'POST',
        url: `/api/v1/nonconformities/${ncId}/capa`,
        headers,
        payload: {},
      })
    ).json().capa.id;

    // Sauter la cause racine est refusé.
    const skipped = await app.inject({
      method: 'POST',
      url: `/api/v1/capa/${capaId}/implemented`,
      headers,
      payload: { effectivenessIndicator: 'Indicateur', effectivenessBaseline: 1 },
    });
    expect(skipped.statusCode).toBe(409);
    expect(skipped.json().details.from).toBe('root_cause_analysis');
    expect(skipped.json().details.allowed).toEqual(['action_planned']);
  });
});

describe('Traçabilité enrichie', () => {
  it('relie la preuve au contrôle déclaré et à l’exigence couverte', async () => {
    const { evidenceId } = await captureTemperatureEvidence();
    const claire = await login(app, USERS.claire);

    const trace = await app.inject({
      method: 'GET',
      url: `/api/v1/evidence/${evidenceId}/trace`,
      headers: authHeaders(claire, 'fr'),
    });
    expect(trace.statusCode).toBe(200);

    const { why } = trace.json().trace;
    expect(why.clause).toBe('8.5');
    // Le contrôle vient de la définition du workflow, pas d'une devinette.
    expect(why.controlCode).toBe('CTRL_TEMP_CHAMBRE_FROIDE');
    expect(why.controlId).toBeTruthy();
    expect(why.requirement).toContain('production');
  });

  it('scelle le contenu et la pièce jointe dans une empreinte unique', async () => {
    const marie = await login(app, USERS.marie);
    const headers = authHeaders(marie);
    const actionId = SEEDED.productionControlDemo;
    const fileId = await registerFile(app, marie, 'photos/poste.jpg');

    await app.inject({ method: 'POST', url: `/api/v1/actions/${actionId}/start`, headers });

    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_03/submit`,
      headers,
      payload: { fileId },
    });
    const second = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_PROD_001_03/submit`,
      headers,
      payload: { fileId },
    });

    // Deux captures du même fichier restent deux preuves distinctes : le
    // scellement porte aussi sur l'auteur, l'étape et l'horodatage.
    expect(first.json().evidence.checksum).not.toBe(second.json().evidence.checksum);
    // Et la seconde remplace explicitement la première.
    expect(second.json().evidence.supersedesId).toBe(first.json().evidence.id);
    expect(second.json().evidence.version).toBe(2);
  });

  it('refuse une pièce jointe appartenant à un autre tenant', async () => {
    const pierre = await login(app, USERS.pierre);
    const marie = await login(app, USERS.marie);
    const foreignFileId = await registerFile(app, pierre, 'photos/beta.jpg');

    const refused = await app.inject({
      method: 'POST',
      url: '/api/v1/evidence',
      headers: authHeaders(marie),
      payload: {
        actionId: SEEDED.productionControlDemo,
        evidenceType: 'photo',
        fileId: foreignFileId,
      },
    });
    expect(refused.statusCode).toBe(404);
  });
});

describe('Clôture de la saisie', () => {
  it('refuse toute preuve ajoutée après la soumission de l’action', async () => {
    const paul = await login(app, USERS.paul);
    const headers = authHeaders(paul);
    const actionId = SEEDED.riskDemo;

    await app.inject({ method: 'POST', url: `/api/v1/actions/${actionId}/start`, headers });
    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_RISK_001_01/submit`,
      headers,
      payload: {
        value: "Rupture d'approvisionnement en ferments lors des pics de production estivaux.",
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_RISK_001_02/submit`,
      headers,
      payload: { value: '6' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/steps/ST_RISK_001_03/submit`,
      headers,
      payload: { value: 'reduire' },
    });

    const submitted = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/submit`,
      headers,
    });
    expect(submitted.json().action.status).toBe('submitted');

    // Ajouter une preuve après la soumission reviendrait à modifier le dossier
    // sur lequel porte la décision d'approbation.
    const late = await app.inject({
      method: 'POST',
      url: '/api/v1/evidence',
      headers,
      payload: { actionId, evidenceType: 'manual', value: 'ajout tardif' },
    });
    expect(late.statusCode).toBe(409);
    expect(late.json().code).toBe('ERR_INVALID_STATE');
  });

  it('bloque la soumission tant qu’une étape obligatoire manque', async () => {
    const sofia = await login(app, USERS.sofia);
    const headers = authHeaders(sofia);
    const actionId = SEEDED.leadershipDemo;

    await app.inject({ method: 'POST', url: `/api/v1/actions/${actionId}/start`, headers });

    const premature = await app.inject({
      method: 'POST',
      url: `/api/v1/actions/${actionId}/submit`,
      headers,
    });
    expect(premature.statusCode).toBe(422);
    expect(premature.json().code).toBe('ERR_REQUIRED_STEP_MISSING');
    expect(premature.json().details.missingSteps.length).toBeGreaterThan(0);
  });
});
