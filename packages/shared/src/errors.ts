import { DEFAULT_LOCALE, localize, type Locale, type LocalizedText } from './i18n.js';

/**
 * Codes d'erreur standardisés — Annexe C de la spécification.
 * Standardised error codes — Appendix C of the specification.
 *
 * Chaque code porte un message utilisateur bilingue (affiché tel quel côté
 * terrain) et un contexte technique documentant le déclencheur.
 */

interface ErrorCatalogEntry {
  message: LocalizedText;
  context: LocalizedText;
  httpStatus: number;
}

export const ERROR_CATALOG = {
  ERR_TENANT_ISOLATION: {
    message: { fr: 'Accès non autorisé', en: 'Access denied' },
    context: { fr: "Tentative d'accès inter-tenant", en: 'Cross-tenant access attempt' },
    httpStatus: 403,
  },
  ERR_GUARDRAIL_VIOLATION: {
    message: {
      fr: 'Valeur hors limite — Action bloquée',
      en: 'Value out of range — Action blocked',
    },
    context: { fr: 'Garde-fou déclenché', en: 'Guardrail triggered' },
    httpStatus: 422,
  },
  ERR_REQUIRED_STEP_MISSING: {
    message: { fr: 'Cette étape est obligatoire', en: 'This step is mandatory' },
    context: { fr: 'Soumission incomplète', en: 'Incomplete submission' },
    httpStatus: 422,
  },
  ERR_REQUIRED_EVIDENCE_MISSING: {
    message: { fr: 'Preuve manquante', en: 'Missing evidence' },
    context: { fr: 'Fichier ou valeur absent', en: 'File or value missing' },
    httpStatus: 422,
  },
  ERR_SEGREGATION_OF_DUTIES: {
    message: {
      fr: 'Vous ne pouvez pas approuver votre propre action',
      en: 'You cannot approve your own action',
    },
    context: { fr: 'Conflit de rôles', en: 'Role conflict' },
    httpStatus: 403,
  },
  ERR_DEADLINE_EXPIRED: {
    message: {
      fr: 'Échéance dépassée — Escalade déclenchée',
      en: 'Deadline exceeded — Escalation triggered',
    },
    context: { fr: 'Action en retard', en: 'Overdue action' },
    httpStatus: 422,
  },
  ERR_AI_UNAVAILABLE: {
    message: {
      fr: 'Guidage enrichi indisponible — Mode standard activé',
      en: 'Enriched guidance unavailable — Standard mode enabled',
    },
    context: { fr: 'Repli IA', en: 'AI fallback' },
    httpStatus: 200,
  },
  ERR_SYNC_CONFLICT: {
    message: { fr: 'Conflit de synchronisation', en: 'Synchronisation conflict' },
    context: { fr: 'Conflit de synchronisation hors ligne', en: 'Offline sync conflict' },
    httpStatus: 409,
  },
  ERR_EFFECTIVENESS_REQUIRED: {
    message: {
      fr: "Vérification d'efficacité requise avant clôture",
      en: 'Effectiveness check required before closure',
    },
    context: { fr: 'CAPA', en: 'CAPA' },
    httpStatus: 422,
  },
  ERR_VERSION_MISMATCH: {
    message: {
      fr: 'Ce document a été modifié entre-temps',
      en: 'This document has been modified in the meantime',
    },
    context: { fr: 'Conflit de version', en: 'Version conflict' },
    httpStatus: 409,
  },
  ERR_NOT_FOUND: {
    message: { fr: 'Ressource introuvable', en: 'Resource not found' },
    context: {
      fr: 'Identifiant inconnu dans le périmètre du tenant',
      en: 'Unknown identifier within the tenant scope',
    },
    httpStatus: 404,
  },
  ERR_INVALID_INPUT: {
    message: { fr: 'Données invalides', en: 'Invalid data' },
    context: { fr: 'Échec de validation', en: 'Validation failure' },
    httpStatus: 400,
  },
  ERR_UNAUTHENTICATED: {
    message: { fr: 'Authentification requise', en: 'Authentication required' },
    context: { fr: 'Jeton absent ou invalide', en: 'Missing or invalid token' },
    httpStatus: 401,
  },
  ERR_FORBIDDEN_ROLE: {
    message: {
      fr: 'Votre rôle ne permet pas cette opération',
      en: 'Your role does not allow this operation',
    },
    context: { fr: 'Contrôle des rôles', en: 'Role-based access control' },
    httpStatus: 403,
  },
  ERR_INVALID_STATE: {
    message: {
      fr: "Cette opération n'est pas possible dans l'état actuel",
      en: 'This operation is not possible in the current state',
    },
    context: { fr: 'Transition de statut interdite', en: 'Forbidden status transition' },
    httpStatus: 409,
  },
} as const satisfies Record<string, ErrorCatalogEntry>;

export type ErrorCode = keyof typeof ERROR_CATALOG;

export interface DomainErrorPayload {
  code: ErrorCode;
  /** Message résolu dans la langue de la requête. */
  message: string;
  context: string;
  locale: Locale;
  details?: Record<string, unknown>;
}

/**
 * Erreur métier transportant un code du catalogue Annexe C.
 * Le message n'est résolu qu'au moment de la sérialisation HTTP, avec la langue
 * négociée pour la requête.
 */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, details?: Record<string, unknown>) {
    const entry = ERROR_CATALOG[code];
    super(entry.message[DEFAULT_LOCALE]);
    this.name = 'DomainError';
    this.code = code;
    this.httpStatus = entry.httpStatus;
    this.details = details;
  }

  toPayload(locale: Locale = DEFAULT_LOCALE): DomainErrorPayload {
    const entry = ERROR_CATALOG[this.code];
    return {
      code: this.code,
      message: localize(entry.message, locale),
      context: localize(entry.context, locale),
      locale,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}
