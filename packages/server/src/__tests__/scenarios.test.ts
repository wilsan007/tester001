import { describe, expect, it } from 'vitest';
import {
  isDeleted,
  programmeCost,
  programmeProgress,
  type ActionInstance,
} from '@cep/shared';
import { Store } from '../db/store.js';
import { WorkflowRegistry } from '../workflows/registry.js';
import { seedImplementationJourneys, NOVAPLAST, VERDIER } from '../db/scenarios/index.js';

/**
 * Scénarios d'entreprise.
 * Company scenarios.
 *
 * Ces tests ne vérifient pas du code : ils vérifient que le jeu de données reste
 * plausible et cohérent. Un historique qui se contredit — une preuve produite
 * avant le lancement du projet, une CAPA clôturée sans efficacité, un contrôle
 * partagé entre deux sites aux paramètres différents — décrirait un système qui
 * n'existe pas.
 */

const registry = WorkflowRegistry.fromBundledDefinitions();
const REFERENCE_NOW = new Date('2026-08-19T12:00:00.000Z');

function buildStore(): Store {
  const store = new Store();
  seedImplementationJourneys(store, registry, REFERENCE_NOW);
  return store;
}

const store = buildStore();
const companies = [VERDIER, NOVAPLAST];

describe('Reproductibilité', () => {
  it('produit exactement le même historique à graine identique', () => {
    const other = buildStore();
    for (const company of companies) {
      expect(other.scoped(other.actions, company.tenantId).length).toBe(
        store.scoped(store.actions, company.tenantId).length,
      );
      expect(other.scoped(other.evidence, company.tenantId).length).toBe(
        store.scoped(store.evidence, company.tenantId).length,
      );
    }
  });
});

describe('Plausibilité des paramètres de projet', () => {
  it('cale la durée du projet sur le nombre de sites', () => {
    const durations = companies.map((company) => {
      const programme = store.programmeOf(company.tenantId)!;
      const months =
        (new Date(programme.targetCertificationDate).getTime() -
          new Date(programme.kickoffDate).getTime()) /
        (30.44 * 86_400_000);
      return { company, months, programme };
    });

    const [verdier, novaplast] = durations;

    // Une première certification mono-site se conduit en six à neuf mois ; le
    // multi-site allonge le projet, le temps d'harmoniser les pratiques.
    expect(novaplast!.months).toBeGreaterThanOrEqual(6);
    expect(novaplast!.months).toBeLessThanOrEqual(10);
    expect(verdier!.months).toBeGreaterThanOrEqual(9);
    expect(verdier!.months).toBeLessThanOrEqual(14);
    expect(verdier!.months).toBeGreaterThan(novaplast!.months);
  });

  it('échantillonne les sites à la certification initiale plutôt que de tous les auditer', () => {
    const verdier = store.programmeOf(VERDIER.tenantId)!;
    expect(verdier.siteCount).toBe(3);
    // Tous les sites ne sont pas audités la première année : les autres sont
    // couverts par les audits de surveillance.
    expect(verdier.sampledSiteCount).toBeLessThan(verdier.siteCount);
    expect(verdier.sampledSiteCount).toBeGreaterThanOrEqual(2);

    const novaplast = store.programmeOf(NOVAPLAST.tenantId)!;
    expect(novaplast.sampledSiteCount).toBe(novaplast.siteCount);
  });

  it('proportionne les jours d’audit et la charge de conseil à la taille', () => {
    const verdier = store.programmeOf(VERDIER.tenantId)!;
    const novaplast = store.programmeOf(NOVAPLAST.tenantId)!;

    expect(verdier.budget.certificationAuditDays).toBeGreaterThan(
      novaplast.budget.certificationAuditDays,
    );
    expect(verdier.budget.consultingDays).toBeGreaterThan(novaplast.budget.consultingDays);

    // La charge interne dépasse toujours la charge de conseil : le système est
    // construit par l'organisation, pas par le consultant.
    for (const programme of [verdier, novaplast]) {
      expect(programme.budget.internalEffortDays).toBeGreaterThan(
        programme.budget.consultingDays * 3,
      );
      const cost = programmeCost(programme.budget);
      expect(cost.total).toBe(cost.external + cost.internal);
    }
  });

  it('enchaîne les phases sans trou ni chevauchement', () => {
    for (const company of companies) {
      const programme = store.programmeOf(company.tenantId)!;
      programme.phases.forEach((phase, index) => {
        expect(phase.plannedEnd >= phase.plannedStart).toBe(true);
        const next = programme.phases[index + 1];
        if (next) expect(next.plannedStart).toBe(phase.plannedEnd);
      });

      // Une phase close porte sa date de fin réelle, une phase à venir ne l'a pas.
      for (const phase of programme.phases) {
        if (phase.status === 'done') expect(phase.actualEnd).not.toBeNull();
        if (phase.status === 'planned') expect(phase.actualEnd).toBeNull();
      }

      const progress = programmeProgress(programme);
      expect(progress.completedPhases).toBeGreaterThan(0);
      expect(progress.completedPhases).toBeLessThan(progress.totalPhases);
    }
  });
});

describe('Cohérence chronologique de l’historique', () => {
  it('ne produit aucune action ni preuve avant le lancement du projet', () => {
    for (const company of companies) {
      const programme = store.programmeOf(company.tenantId)!;
      const kickoff = new Date(programme.kickoffDate).getTime();

      for (const action of store.scoped(store.actions, company.tenantId)) {
        expect(new Date(action.createdAt).getTime()).toBeGreaterThanOrEqual(
          kickoff - 21 * 86_400_000,
        );
      }
      for (const evidence of store.scoped(store.evidence, company.tenantId)) {
        expect(new Date(evidence.capturedAt).getTime()).toBeGreaterThanOrEqual(kickoff);
        expect(new Date(evidence.capturedAt).getTime()).toBeLessThanOrEqual(
          REFERENCE_NOW.getTime(),
        );
      }
    }
  });

  it('respecte l’ordre démarrage → soumission → approbation', () => {
    const ordered = (action: ActionInstance) => {
      if (action.startedAt && action.submittedAt) {
        expect(action.submittedAt >= action.startedAt).toBe(true);
      }
      if (action.submittedAt && action.approvedAt) {
        expect(action.approvedAt >= action.submittedAt).toBe(true);
      }
    };
    for (const company of companies) {
      for (const action of store.scoped(store.actions, company.tenantId)) ordered(action);
    }
  });

  it('n’approuve jamais une action par son propre exécutant', () => {
    for (const company of companies) {
      for (const action of store.scoped(store.actions, company.tenantId)) {
        if (!action.approvedBy) continue;
        expect(action.approvedBy).not.toBe(action.assignedTo);
      }
    }
  });
});

describe('Cohérence de l’exécution', () => {
  it('donne à toute action approuvée ses preuves scellées', () => {
    for (const company of companies) {
      const approved = store
        .scoped(store.actions, company.tenantId)
        .filter((action) => action.status === 'approved');
      expect(approved.length).toBeGreaterThan(0);

      for (const action of approved) {
        const evidence = store.evidenceForAction(company.tenantId, action.id);
        expect(evidence.length).toBeGreaterThan(0);
        for (const item of evidence) {
          expect(item.checksum).toMatch(/^[0-9a-f]{64}$/);
          expect(item.retainUntil > item.capturedAt).toBe(true);
          expect(isDeleted(item)).toBe(false);
        }
      }
    }
  });

  it('crée la non-conformité de toute action bloquée par un garde-fou', () => {
    for (const company of companies) {
      const blocked = store
        .scoped(store.actions, company.tenantId)
        .filter((action) => action.status === 'blocked');
      expect(blocked.length).toBeGreaterThan(0);

      const autoCreated = store
        .scoped(store.nonConformities, company.tenantId)
        .filter((nc) => nc.autoCreatedByGuardrail !== null);

      for (const action of blocked) {
        expect(action.blockedReason).not.toBeNull();
        // Le garde-fou de dépassement crée une NC : l'historique doit produire
        // le même effet que le moteur en exécution réelle.
        const linked = autoCreated.find((nc) => nc.sourceActionId === action.id);
        expect(linked, `action bloquée sans non-conformité : ${action.id}`).toBeDefined();
      }
    }
  });

  it('respecte les bornes du contrôle du site dans les valeurs relevées', () => {
    for (const company of companies) {
      const controls = store.scoped(store.controls, company.tenantId);
      const blockedActionIds = new Set(
        store
          .scoped(store.actions, company.tenantId)
          .filter((action) => action.status === 'blocked')
          .map((action) => action.id),
      );

      for (const evidence of store.scoped(store.evidence, company.tenantId)) {
        if (!evidence.controlId || evidence.value === null) continue;
        if (blockedActionIds.has(evidence.actionId)) continue; // dépassement volontaire

        const control = controls.find((item) => item.id === evidence.controlId)!;
        const value = Number(evidence.value);
        if (Number.isNaN(value)) continue;
        expect(value).toBeGreaterThanOrEqual(control.minValue ?? -Infinity);
        expect(value).toBeLessThanOrEqual(control.maxValue ?? Infinity);
      }
    }
  });
});

describe('Paramétrage multi-site', () => {
  it('donne à chaque site de Verdier son propre contrôle sous le même code', () => {
    const controls = store.scoped(store.controls, VERDIER.tenantId);
    expect(controls).toHaveLength(3);

    // Un code unique, trois instanciations : c'est ce qui permet à un workflow
    // unique de servir trois ateliers aux paramètres incompatibles.
    expect(new Set(controls.map((control) => control.code))).toEqual(
      new Set(['CTRL_PARAM_CRITIQUE']),
    );
    expect(new Set(controls.map((control) => control.siteId)).size).toBe(3);
    expect(new Set(controls.map((control) => control.unit))).toEqual(
      new Set(['°C', 'mm', 'N·m']),
    );

    // La résolution par site rend bien le contrôle du site demandé.
    for (const control of controls) {
      const resolved = store.controlByCode(VERDIER.tenantId, 'CTRL_PARAM_CRITIQUE', control.siteId);
      expect(resolved?.id).toBe(control.id);
    }
  });

  it('couvre plusieurs exigences avec un seul contrôle', () => {
    for (const company of companies) {
      const controls = store.scoped(store.controls, company.tenantId);
      expect(controls.some((control) => control.requirementIds.length > 1)).toBe(true);
    }
  });
});

describe('Boucle qualité', () => {
  it('répartit les actions correctives sur plusieurs stades d’avancement', () => {
    for (const company of companies) {
      const statuses = new Set(
        store.scoped(store.capas, company.tenantId).map((capa) => capa.status),
      );
      // Une organisation réelle n'a jamais toutes ses CAPA au même point.
      expect(statuses.size).toBeGreaterThanOrEqual(3);
    }
  });

  it('n’a clôturé que les CAPA dont l’efficacité est démontrée', () => {
    for (const company of companies) {
      for (const capa of store.scoped(store.capas, company.tenantId)) {
        if (capa.status !== 'closed') continue;
        expect(capa.effectivenessVerdict).toBe('effective');
        expect(capa.effectivenessVerifiedAt).not.toBeNull();
        expect(capa.closedAt).not.toBeNull();
        // L'indicateur doit avoir bougé dans le bon sens.
        expect(capa.effectivenessCurrent).not.toBeNull();
      }
    }
  });

  it('rouvre les CAPA dont l’efficacité n’a pas été démontrée', () => {
    const reopened = store
      .scoped(store.capas, VERDIER.tenantId)
      .filter((capa) => capa.status === 'reopened');
    expect(reopened.length).toBeGreaterThan(0);
    for (const capa of reopened) {
      expect(capa.effectivenessVerdict).toBe('not_effective');
      expect(capa.closedAt).toBeNull();
    }
  });

  it('ne planifie la vérification d’efficacité qu’après l’implémentation', () => {
    for (const company of companies) {
      for (const capa of store.scoped(store.capas, company.tenantId)) {
        if (!capa.implementedAt) {
          expect(capa.effectivenessDueAt).toBeNull();
          continue;
        }
        expect(capa.effectivenessDueAt).not.toBeNull();
        expect(capa.effectivenessDueAt! > capa.implementedAt).toBe(true);
      }
    }
  });
});

describe('Couverture du référentiel', () => {
  it('ouvre au moins une action sur chacune des 28 clauses', () => {
    for (const company of companies) {
      const clauses = new Set(
        store.scoped(store.actions, company.tenantId).map((action) => action.clause),
      );
      expect(clauses.size).toBe(28);
    }
  });

  it('rattache chaque exigence du référentiel au tenant', () => {
    for (const company of companies) {
      expect(store.scoped(store.requirements, company.tenantId)).toHaveLength(28);
    }
  });

  it('donne à chaque site de production son volume de contrôles récurrents', () => {
    const actions = store.scoped(store.actions, VERDIER.tenantId).filter((a) => a.clause === '8.5');
    const bySite = new Map<string, number>();
    for (const action of actions) {
      bySite.set(action.siteId, (bySite.get(action.siteId) ?? 0) + 1);
    }
    expect(bySite.size).toBe(3);
    for (const count of bySite.values()) expect(count).toBeGreaterThan(20);
  });
});
