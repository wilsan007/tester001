import type { Store } from '../store.js';
import type { WorkflowRegistry } from '../../workflows/registry.js';
import { buildCompany, type ScenarioResult } from './builder.js';
import { VERDIER } from './verdier.js';
import { NOVAPLAST } from './novaplast.js';

export { VERDIER } from './verdier.js';
export { NOVAPLAST } from './novaplast.js';
export type { ScenarioResult } from './builder.js';

/**
 * Deux organisations engagées dans une première certification ISO 9001.
 *
 * Elles diffèrent sur ce qui compte réellement : le nombre de sites, donc la
 * durée du projet, la charge de conseil, l'échantillonnage d'audit et la
 * difficulté d'harmoniser des pratiques locales.
 */
export function seedImplementationJourneys(
  store: Store,
  registry: WorkflowRegistry,
  now: Date = new Date(),
): ScenarioResult[] {
  return [
    buildCompany(store, registry, VERDIER, now),
    buildCompany(store, registry, NOVAPLAST, now),
  ];
}
