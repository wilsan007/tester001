import type { ActionInstance, UserProfile } from '@cep/shared';
import { Store } from './store.js';
import type { WorkflowRegistry } from '../workflows/registry.js';

/**
 * Jeu de démonstration.
 *
 * Deux tenants sont créés afin que l'isolation multi-tenant soit réellement
 * exerçable (§7.4, scénario 3) : « Demo » (agroalimentaire) et « Beta »
 * (mécanique). Aucune donnée normative ISO n'y figure.
 */

export const DEMO_TENANT_ID = '11111111-1111-4111-8111-111111111111';
export const BETA_TENANT_ID = '22222222-2222-4222-8222-222222222222';

export const DEMO_SITE_ID = '11111111-1111-4111-8111-1111111111a1';
export const BETA_SITE_ID = '22222222-2222-4222-8222-2222222222a1';

export const USER_MARIE = '11111111-1111-4111-8111-1111111111b1'; // opératrice, tenant Demo
export const USER_CLAIRE = '11111111-1111-4111-8111-1111111111b2'; // responsable qualité, Demo
export const USER_PAUL = '11111111-1111-4111-8111-1111111111b3'; // process owner, Demo
export const USER_SOFIA = '11111111-1111-4111-8111-1111111111b4'; // directrice de site, Demo
export const USER_PIERRE = '22222222-2222-4222-8222-2222222222b1'; // opérateur, tenant Beta

const now = () => new Date().toISOString();

function user(profile: UserProfile): UserProfile {
  return profile;
}

function daysFromNow(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export function seedStore(store: Store, registry: WorkflowRegistry): Store {
  store.tenants.set(DEMO_TENANT_ID, {
    id: DEMO_TENANT_ID,
    name: 'Fromagerie Demo',
    industry: 'agroalimentaire',
    timezone: 'Europe/Paris',
    requireSegregationOfDuties: true,
    capaEffectivenessWaitMonths: 3,
  });
  store.tenants.set(BETA_TENANT_ID, {
    id: BETA_TENANT_ID,
    name: 'Beta Mécanique',
    industry: 'mécanique de précision',
    timezone: 'Europe/Paris',
    requireSegregationOfDuties: true,
    capaEffectivenessWaitMonths: 6,
  });

  store.sites.set(DEMO_SITE_ID, {
    id: DEMO_SITE_ID,
    tenantId: DEMO_TENANT_ID,
    name: 'Site de Saint-Just',
    timezone: 'Europe/Paris',
  });
  store.sites.set(BETA_SITE_ID, {
    id: BETA_SITE_ID,
    tenantId: BETA_TENANT_ID,
    name: 'Atelier Nord',
    timezone: 'Europe/Paris',
  });

  const users: UserProfile[] = [
    user({ id: USER_MARIE, tenantId: DEMO_TENANT_ID, fullName: 'Marie Lemoine', email: 'marie@demo.test', role: 'operator', siteId: DEMO_SITE_ID, departmentId: null }),
    user({ id: USER_CLAIRE, tenantId: DEMO_TENANT_ID, fullName: 'Claire Nguyen', email: 'claire@demo.test', role: 'quality_manager', siteId: DEMO_SITE_ID, departmentId: null }),
    user({ id: USER_PAUL, tenantId: DEMO_TENANT_ID, fullName: 'Paul Ferreira', email: 'paul@demo.test', role: 'process_owner', siteId: DEMO_SITE_ID, departmentId: null }),
    user({ id: USER_SOFIA, tenantId: DEMO_TENANT_ID, fullName: 'Sofia Diallo', email: 'sofia@demo.test', role: 'site_manager', siteId: DEMO_SITE_ID, departmentId: null }),
    user({ id: USER_PIERRE, tenantId: BETA_TENANT_ID, fullName: 'Pierre Ancel', email: 'pierre@beta.test', role: 'operator', siteId: BETA_SITE_ID, departmentId: null }),
  ];
  for (const profile of users) store.users.set(profile.id, profile);

  // --- Référentiel opérationnel du tenant Demo -------------------------------
  const processId = '11111111-1111-4111-8111-1111111111c1';
  store.processes.set(processId, {
    id: processId,
    tenantId: DEMO_TENANT_ID,
    code: 'P-001',
    name: { fr: 'Affinage et conditionnement', en: 'Ripening and packaging' },
  });

  // Exigences : reformulations opérationnelles internes, jamais le texte ISO.
  const requirementIds: Record<string, string> = {};
  const clauses: Array<[string, string, string]> = [
    ['4.1',
      'Documenter les enjeux internes et externes du système de management',
      'Document the internal and external issues of the management system'],
    ['5.1',
      "Apporter la preuve de l'engagement de la direction et de la culture qualité",
      'Provide evidence of leadership commitment and of the quality culture'],
    ['6.1',
      'Tenir à jour un registre des risques et opportunités évalué',
      'Maintain an assessed risk and opportunity register'],
    ['8.5',
      'Maîtriser les paramètres de production et en conserver la preuve',
      'Control production parameters and retain the evidence'],
    ['8.7',
      'Identifier, isoler et statuer sur toute sortie non conforme',
      'Identify, quarantine and decide on every nonconforming output'],
    ['10.2',
      "Éliminer la cause racine et vérifier l'efficacité des actions correctives",
      'Eliminate the root cause and verify corrective action effectiveness'],
  ];
  clauses.forEach(([clause, fr, en], index) => {
    const id = `11111111-1111-4111-8111-11111111d0${index + 1}`;
    requirementIds[clause!] = id;
    store.requirements.set(id, {
      id,
      tenantId: DEMO_TENANT_ID,
      standard: 'ISO9001',
      clause: clause!,
      operationalRequirement: { fr: fr!, en: en! },
    });
  });

  // Contrôle opérationnel portant les seuils faisant autorité (§5.3).
  // Un seul contrôle couvre deux exigences : principe « One Control → Multiple
  // Requirements » (§1.2).
  const controlId = '11111111-1111-4111-8111-1111111111e1';
  store.controls.set(controlId, {
    id: controlId,
    tenantId: DEMO_TENANT_ID,
    code: 'CTRL_TEMP_CHAMBRE_FROIDE',
    name: { fr: 'Température de la chambre froide', en: 'Cold room temperature' },
    processId,
    frequency: 'per_batch',
    targetValue: 3,
    minValue: 2,
    maxValue: 4,
    unit: '°C',
    requirementIds: [requirementIds['8.5']!, requirementIds['8.7']!],
  });

  // --- Sources de contexte pour le RAG tenant-scopé --------------------------
  const contextSeeds: Array<[string, string, string, string]> = [
    ['organization_chart', 'ORG-2026',
      '45 employés répartis sur 2 sites, 3 process owners désignés',
      '45 employees across 2 sites, 3 designated process owners'],
    ['process_list', 'P-001',
      'Affinage et conditionnement — propriétaire : Paul Ferreira',
      'Ripening and packaging — owner: Paul Ferreira'],
    ['previous_audit', 'AUDIT-2025-02',
      'Point fort relevé sur la communication interne ; 2 OFI ouvertes',
      'Strength noted on internal communication; 2 improvement opportunities open'],
    ['regulatory_watch', 'VEILLE-2026-Q2',
      "Évolution des règles d'étiquetage export en cours d'analyse",
      'Changes to export labelling rules under analysis'],
    ['market_data', 'MARCHE-2026',
      'Pression sur les délais de livraison en grande distribution',
      'Pressure on delivery lead times in mass retail'],
    ['industry_profile', 'SECTEUR-AGRO',
      "Chaîne du froid et approvisionnement en eau sensibles au climat",
      'Cold chain and water supply sensitive to climate'],
    ['control_thresholds', 'CTRL_TEMP_CHAMBRE_FROIDE',
      'Cible 3 °C — plage admise 2 à 4 °C',
      'Target 3 °C — accepted range 2 to 4 °C'],
    ['recent_nc', 'NC-2025-034',
      'Rupture de chaîne du froid lors du transfert entre ateliers',
      'Cold chain break during transfer between workshops'],
    ['recent_nc', 'NC-2025-041',
      'Étiquetage de lot illisible après lavage du bac',
      'Batch label unreadable after crate washing'],
    ['batch_history', 'LOT-240117',
      'Dernier lot conforme, température relevée à 3,2 °C',
      'Last batch conforming, temperature recorded at 3.2 °C'],
    ['incoming_inspection', 'REC-2026-018',
      'Contrôle de réception du lait cru conforme',
      'Raw milk incoming inspection conforming'],
    ['customer_requirements', 'CLI-EXPORT-01',
      'Concession soumise à accord écrit du client export',
      'Concession subject to written approval from the export customer'],
    ['procedures', 'PR-CONF-02',
      'Procédure de confinement produit',
      'Product containment procedure'],
    ['awareness_history', 'BRIEF-2026-05',
      'Brief qualité de 5 minutes sur le signalement des écarts',
      '5-minute quality briefing on reporting deviations'],
    ['policy', 'POL-QUAL-V4',
      'Politique qualité version 4, approuvée en janvier',
      'Quality policy version 4, approved in January'],
  ];
  contextSeeds.forEach(([sourceKey, reference, fr, en], index) => {
    const id = `11111111-1111-4111-8111-1111111f${String(index).padStart(4, '0')}`;
    store.contextSources.set(id, {
      id,
      tenantId: DEMO_TENANT_ID,
      sourceKey: sourceKey!,
      reference: reference!,
      summary: { fr: fr!, en: en! },
    });
  });

  // --- Actions assignées -----------------------------------------------------
  const assignments: Array<{
    id: string;
    tenantId: string;
    siteId: string;
    workflowKey: string;
    actionDefinitionId: string;
    assignedTo: string;
    dueInDays: number;
    processId: string | null;
  }> = [
    { id: '11111111-1111-4111-8111-11111111aa01', tenantId: DEMO_TENANT_ID, siteId: DEMO_SITE_ID, workflowKey: 'WF_PRODUCTION_CONTROL', actionDefinitionId: 'ACT_PROD_001', assignedTo: USER_MARIE, dueInDays: 1, processId },
    { id: '11111111-1111-4111-8111-11111111aa02', tenantId: DEMO_TENANT_ID, siteId: DEMO_SITE_ID, workflowKey: 'WF_CONTEXT_ANALYSIS', actionDefinitionId: 'ACT_CTX_001', assignedTo: USER_PAUL, dueInDays: 21, processId },
    { id: '11111111-1111-4111-8111-11111111aa03', tenantId: DEMO_TENANT_ID, siteId: DEMO_SITE_ID, workflowKey: 'WF_LEADERSHIP_REVIEW', actionDefinitionId: 'ACT_LEAD_001', assignedTo: USER_SOFIA, dueInDays: 14, processId: null },
    { id: '11111111-1111-4111-8111-11111111aa04', tenantId: DEMO_TENANT_ID, siteId: DEMO_SITE_ID, workflowKey: 'WF_RISK_OPPORTUNITY', actionDefinitionId: 'ACT_RISK_001', assignedTo: USER_PAUL, dueInDays: 30, processId },
    { id: '11111111-1111-4111-8111-11111111aa05', tenantId: DEMO_TENANT_ID, siteId: DEMO_SITE_ID, workflowKey: 'WF_NC_HANDLING', actionDefinitionId: 'ACT_NC_001', assignedTo: USER_MARIE, dueInDays: 2, processId },
    // Action du tenant Beta : cible des tentatives d'accès inter-tenant.
    { id: '22222222-2222-4222-8222-22222222aa01', tenantId: BETA_TENANT_ID, siteId: BETA_SITE_ID, workflowKey: 'WF_PRODUCTION_CONTROL', actionDefinitionId: 'ACT_PROD_001', assignedTo: USER_PIERRE, dueInDays: 1, processId: null },
  ];

  for (const assignment of assignments) {
    const resolved = registry.resolve(assignment.workflowKey, assignment.actionDefinitionId);
    if (!resolved) {
      throw new Error(
        `Seed impossible : ${assignment.workflowKey}/${assignment.actionDefinitionId} introuvable`,
      );
    }
    const instance: ActionInstance = {
      id: assignment.id,
      tenantId: assignment.tenantId,
      workflowId: resolved.workflow.id,
      workflowVersion: resolved.workflow.version,
      actionDefinitionId: resolved.action.actionId,
      title: resolved.action.title,
      clause: resolved.workflow.standardClause,
      siteId: assignment.siteId,
      processId: assignment.processId,
      assignedTo: assignment.assignedTo,
      status: 'assigned',
      dueAt: daysFromNow(assignment.dueInDays),
      startedAt: null,
      submittedAt: null,
      approvedAt: null,
      approvedBy: null,
      blockedReason: null,
      createdAt: now(),
      updatedAt: now(),
    };
    store.actions.set(instance.id, instance);
  }

  return store;
}
