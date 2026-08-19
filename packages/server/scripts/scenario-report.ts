/**
 * Rapport de contrôle des scénarios d'entreprise.
 *
 * Affiche, pour chaque organisation simulée, la durée du projet, l'avancement,
 * le budget et les volumes de données produits. Sert à vérifier d'un coup d'œil
 * que le jeu de données reste plausible après modification d'un paramètre.
 *
 *   npm run scenario:report -w @cep/server
 */
import { WorkflowRegistry } from '../src/workflows/registry.js';
import { Store } from '../src/db/store.js';
import { seedImplementationJourneys } from '../src/db/scenarios/index.js';
import { programmeCost, programmeProgress } from '@cep/shared';

const registry = WorkflowRegistry.fromBundledDefinitions();
const store = new Store();
const results = seedImplementationJourneys(store, registry, new Date('2026-08-19T12:00:00Z'));

for (const result of results) {
  const tenant = store.tenants.get(result.tenantId)!;
  const programme = result.programme;
  const progress = programmeProgress(programme);
  const cost = programmeCost(programme.budget);
  const actions = store.scoped(store.actions, result.tenantId);
  const byStatus = actions.reduce<Record<string, number>>((acc, a) => {
    acc[a.status] = (acc[a.status] ?? 0) + 1;
    return acc;
  }, {});
  const capas = store.scoped(store.capas, result.tenantId);

  console.log('='.repeat(72));
  console.log(`${tenant.name} — ${programme.employeeCount} salariés, ${programme.siteCount} site(s)`);
  console.log(`  lancement ${programme.kickoffDate} → certificat visé ${programme.targetCertificationDate}`);
  const months = (new Date(programme.targetCertificationDate).getTime() - new Date(programme.kickoffDate).getTime()) / (30.44 * 86400000);
  console.log(`  durée du projet : ${months.toFixed(1)} mois`);
  console.log(`  phase en cours  : ${progress.currentPhase?.key ?? '—'} (${progress.completedPhases}/${progress.totalPhases} phases closes)`);
  console.log(`  sites audités à l'initial : ${programme.sampledSiteCount}/${programme.siteCount}`);
  console.log(`  coût externe ${cost.external.toLocaleString('fr-FR')} € · charge interne ${programme.budget.internalEffortDays} j (${cost.internal.toLocaleString('fr-FR')} €) · total ${cost.total.toLocaleString('fr-FR')} €`);
  console.log(`  actions ${actions.length} :`, byStatus);
  const ncs = store.scoped(store.nonConformities, result.tenantId);
  const auto = ncs.filter((n) => n.autoCreatedByGuardrail !== null).length;
  console.log(`  preuves ${store.scoped(store.evidence, result.tenantId).length} · NC ${ncs.length} (dont ${auto} auto-créées par garde-fou) · CAPA ${capas.length}`);
  const ctrl = store.scoped(store.controls, result.tenantId).map((c) => `${c.code}@${store.sites.get(c.siteId ?? '')?.name ?? 'transverse'} ${c.minValue}-${c.maxValue}${c.unit ?? ''}`);
  console.log('  contrôles :', ctrl.join(' | '));
  console.log(`  statuts CAPA :`, capas.reduce<Record<string, number>>((acc, c) => { acc[c.status] = (acc[c.status] ?? 0) + 1; return acc; }, {}));
  console.log(`  utilisateurs ${store.usersOfTenant(result.tenantId).length} · contrôles ${store.scoped(store.controls, result.tenantId).length} · exigences ${store.scoped(store.requirements, result.tenantId).length}`);
}
