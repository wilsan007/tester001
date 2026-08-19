import { randomUUID } from 'node:crypto';
import type {
  ImplementationProgramme,
  LocalizedText,
  ActionInstance,
  AiInteractionLog,
  AuditLogEntry,
  Capa,
  Evidence,
  IntegrityAlert,
  NonConformity,
  SecurityAlert,
  StepSubmission,
  UserProfile,
} from '@cep/shared';

export interface Tenant {
  id: string;
  name: string;
  industry: string;
  timezone: string;
  requireSegregationOfDuties: boolean;
  capaEffectivenessWaitMonths: number;
}

export interface Site {
  id: string;
  tenantId: string;
  name: string;
  timezone: string;
}

export interface Process {
  id: string;
  tenantId: string;
  code: string;
  name: LocalizedText;
}

/** Contrôle opérationnel : source unique et faisant autorité des seuils (R2). */
export interface Control {
  id: string;
  tenantId: string;
  code: string;
  name: LocalizedText;
  /**
   * Site portant ce contrôle. `null` désigne un contrôle applicable à toute
   * l'organisation. Un même code peut être instancié sur plusieurs sites avec
   * des seuils différents : c'est ainsi qu'un workflow unique sert trois
   * ateliers aux paramètres distincts.
   */
  siteId: string | null;
  processId: string | null;
  frequency: string;
  targetValue: number | null;
  minValue: number | null;
  maxValue: number | null;
  unit: string | null;
  /** Exigences couvertes — « One Control → Multiple Requirements » (§1.2). */
  requirementIds: string[];
}

export interface Requirement {
  id: string;
  tenantId: string;
  standard: string;
  clause: string;
  /** Reformulation opérationnelle interne, bilingue (jamais le texte ISO). */
  operationalRequirement: LocalizedText;
}

export interface StoredFile {
  id: string;
  tenantId: string;
  bucket: string;
  objectKey: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  uploadedBy: string;
  uploadedAt: string;
}

/** Contexte historique servant au RAG tenant-scopé du moteur IA (§5.1). */
export interface ContextSourceRecord {
  id: string;
  tenantId: string;
  sourceKey: string;
  reference: string;
  /** Résumé bilingue exploité par le guidage IA. */
  summary: LocalizedText;
}

/**
 * Dépôt de données en mémoire.
 *
 * Il implémente la même sémantique d'isolation que les policies RLS de la
 * migration 0003 : toute lecture est filtrée par `tenantId`, et un accès
 * inter-tenant lève une erreur au lieu de retourner la ligne. La cible de
 * production est PostgreSQL/Supabase ; cette implémentation permet d'exécuter et
 * de tester la plateforme sans base externe.
 */
export class Store {
  readonly tenants = new Map<string, Tenant>();
  readonly sites = new Map<string, Site>();
  readonly users = new Map<string, UserProfile>();
  readonly processes = new Map<string, Process>();
  readonly requirements = new Map<string, Requirement>();
  readonly controls = new Map<string, Control>();
  readonly actions = new Map<string, ActionInstance>();
  readonly submissions = new Map<string, StepSubmission>();
  readonly evidence = new Map<string, Evidence>();
  readonly files = new Map<string, StoredFile>();
  readonly nonConformities = new Map<string, NonConformity>();
  readonly capas = new Map<string, Capa>();
  readonly contextSources = new Map<string, ContextSourceRecord>();
  /** Programmes de mise en conformité, un par tenant engagé dans une certification. */
  readonly programmes = new Map<string, ImplementationProgramme>();

  readonly auditLog: AuditLogEntry[] = [];
  readonly aiInteractionLog: AiInteractionLog[] = [];
  readonly securityAlerts: SecurityAlert[] = [];
  readonly integrityAlerts: IntegrityAlert[] = [];

  newId(): string {
    return randomUUID();
  }

  /** Équivalent applicatif de `USING (tenant_id = app_current_tenant())`. */
  scoped<T extends { tenantId: string }>(collection: Map<string, T>, tenantId: string): T[] {
    return [...collection.values()].filter((row) => row.tenantId === tenantId);
  }

  findScoped<T extends { tenantId: string }>(
    collection: Map<string, T>,
    tenantId: string,
    id: string,
  ): T | undefined {
    const row = collection.get(id);
    if (!row || row.tenantId !== tenantId) return undefined;
    return row;
  }

  /** Retourne la ligne quel que soit son tenant — réservé à la détection d'intrusion. */
  peekAnyTenant<T>(collection: Map<string, T>, id: string): T | undefined {
    return collection.get(id);
  }

  programmeOf(tenantId: string): ImplementationProgramme | undefined {
    return [...this.programmes.values()].find((row) => row.tenantId === tenantId);
  }

  usersOfTenant(tenantId: string): UserProfile[] {
    return this.scoped(this.users, tenantId);
  }

  submissionsForAction(tenantId: string, actionId: string): StepSubmission[] {
    return this.scoped(this.submissions, tenantId)
      .filter((row) => row.actionId === actionId)
      .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  }

  /**
   * Preuves vivantes d'une action, dans l'ordre de capture.
   * Les preuves supprimées logiquement en sont exclues : elles ne doivent ni
   * s'afficher, ni être chaînées comme version précédente (§2.4).
   */
  evidenceForAction(tenantId: string, actionId: string): Evidence[] {
    return this.evidenceForActionIncludingDeleted(tenantId, actionId).filter(
      (row) => row.deletedAt === null,
    );
  }

  /** Variante destinée à l'audit, qui doit voir ce qui a été retiré. */
  evidenceForActionIncludingDeleted(tenantId: string, actionId: string): Evidence[] {
    return this.scoped(this.evidence, tenantId)
      .filter((row) => row.actionId === actionId)
      .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }

  contextSourcesFor(tenantId: string, sourceKeys: string[]): ContextSourceRecord[] {
    if (sourceKeys.length === 0) return [];
    return this.scoped(this.contextSources, tenantId).filter((row) =>
      sourceKeys.includes(row.sourceKey),
    );
  }

  /**
   * Contrôle portant ce code pour un site donné.
   * Le contrôle du site prime sur le contrôle transverse ; à défaut des deux,
   * rien n'est retourné et l'appelant doit signaler l'écart de paramétrage.
   */
  controlByCode(tenantId: string, code: string, siteId?: string | null): Control | undefined {
    const candidates = this.scoped(this.controls, tenantId).filter((row) => row.code === code);
    return (
      (siteId ? candidates.find((row) => row.siteId === siteId) : undefined) ??
      candidates.find((row) => row.siteId === null) ??
      (siteId ? undefined : candidates[0])
    );
  }

  requirementByClause(tenantId: string, clause: string): Requirement | undefined {
    return this.scoped(this.requirements, tenantId).find((row) => row.clause === clause);
  }

  nextReference(tenantId: string, prefix: string, collection: Map<string, { tenantId: string; reference: string }>): string {
    const year = new Date().getUTCFullYear();
    const existing = this.scoped(collection, tenantId).filter((row) =>
      row.reference.startsWith(`${prefix}-${year}-`),
    ).length;
    return `${prefix}-${year}-${String(existing + 1).padStart(3, '0')}`;
  }
}
