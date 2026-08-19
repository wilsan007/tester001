import type { Locale } from '@cep/shared';

/**
 * Dictionnaire de l'interface — français / anglais.
 * UI dictionary — French / English.
 *
 * Les libellés métier (titres de workflow, instructions d'étape, messages de
 * garde-fou) proviennent de l'API, déjà résolus dans la langue négociée. Ce
 * dictionnaire ne couvre que le châssis applicatif.
 */

export const MESSAGES = {
  appName: { fr: 'Compliance Execution Platform', en: 'Compliance Execution Platform' },
  appSubtitle: { fr: 'Module ISO 9001', en: 'ISO 9001 module' },

  'nav.actions': { fr: 'Mes actions', en: 'My actions' },
  'nav.dashboard': { fr: 'Tableau de bord', en: 'Dashboard' },
  'nav.quality': { fr: 'Qualité', en: 'Quality' },
  'nav.auditReadiness': { fr: 'Préparation audit', en: 'Audit readiness' },
  'nav.workflows': { fr: 'Workflows', en: 'Workflows' },
  'nav.programme': { fr: 'Programme', en: 'Programme' },
  'nav.signOut': { fr: 'Se déconnecter', en: 'Sign out' },
  'nav.language': { fr: 'Langue', en: 'Language' },

  'login.title': { fr: 'Connexion', en: 'Sign in' },
  'login.intro': {
    fr: "Accédez aux actions qualité qui vous sont assignées.",
    en: 'Access the quality actions assigned to you.',
  },
  'login.email': { fr: 'Adresse e-mail', en: 'Email address' },
  'login.password': { fr: 'Mot de passe', en: 'Password' },
  'login.submit': { fr: 'Se connecter', en: 'Sign in' },
  'login.demoHint': {
    fr: 'Jeu de démonstration : mot de passe « demo ».',
    en: 'Demo dataset: password "demo".',
  },
  'login.demoAccounts': { fr: 'Comptes de démonstration', en: 'Demo accounts' },

  'actions.title': { fr: 'Actions assignées', en: 'Assigned actions' },
  'actions.empty': {
    fr: 'Aucune action ne vous est assignée pour le moment.',
    en: 'No action is assigned to you at the moment.',
  },
  'actions.due': { fr: 'Échéance', en: 'Due' },
  'actions.clause': { fr: 'Clause', en: 'Clause' },
  'actions.open': { fr: 'Ouvrir', en: 'Open' },
  'actions.overdue': { fr: 'En retard', en: 'Overdue' },

  'status.assigned': { fr: 'Assignée', en: 'Assigned' },
  'status.in_progress': { fr: 'En cours', en: 'In progress' },
  'status.blocked': { fr: 'Bloquée', en: 'Blocked' },
  'status.submitted': { fr: 'Soumise', en: 'Submitted' },
  'status.approved': { fr: 'Approuvée', en: 'Approved' },
  'status.rejected': { fr: 'Rejetée', en: 'Rejected' },

  'runner.start': { fr: "Démarrer l'action", en: 'Start the action' },
  'runner.step': { fr: 'Étape', en: 'Step' },
  'runner.of': { fr: 'sur', en: 'of' },
  'runner.required': { fr: 'Obligatoire', en: 'Mandatory' },
  'runner.optional': { fr: 'Facultative', en: 'Optional' },
  'runner.submitStep': { fr: "Valider l'étape", en: 'Validate step' },
  'runner.submitAction': { fr: "Soumettre l'action", en: 'Submit action' },
  'runner.approve': { fr: 'Approuver', en: 'Approve' },
  'runner.reject': { fr: 'Rejeter', en: 'Reject' },
  'runner.justification': { fr: 'Justification', en: 'Justification' },
  'runner.justificationRequired': {
    fr: 'Justification requise ({count} caractères minimum)',
    en: 'Justification required ({count} characters minimum)',
  },
  'runner.attachFile': { fr: 'Joindre un fichier', en: 'Attach a file' },
  'runner.fileAttached': { fr: 'Fichier enregistré', en: 'File recorded' },
  'runner.evidenceCaptured': { fr: 'Preuve enregistrée', en: 'Evidence recorded' },
  'runner.checksum': { fr: 'Empreinte SHA-256', en: 'SHA-256 checksum' },
  'runner.blocked': { fr: 'Action bloquée', en: 'Action blocked' },
  'runner.blockedHelp': {
    fr: "Un garde-fou s'est déclenché. Le responsable qualité doit traiter l'exception.",
    en: 'A guardrail was triggered. The quality manager must handle the exception.',
  },
  'runner.ncCreated': {
    fr: 'Une non-conformité a été créée automatiquement.',
    en: 'A nonconformity was created automatically.',
  },
  'runner.exception': { fr: "Traiter l'exception", en: 'Handle the exception' },
  'runner.exceptionResolution': { fr: 'Résolution documentée', en: 'Documented resolution' },
  'runner.allStepsDone': {
    fr: 'Toutes les étapes obligatoires sont renseignées.',
    en: 'All mandatory steps are complete.',
  },
  'runner.approvalPending': {
    fr: "En attente d'approbation par le responsable qualité.",
    en: 'Awaiting approval by the quality manager.',
  },
  'runner.segregationNotice': {
    fr: "Séparation des rôles : l'exécutant ne peut pas approuver sa propre action.",
    en: 'Segregation of duties: the performer cannot approve their own action.',
  },

  'ai.title': { fr: 'Assistant terrain', en: 'Field assistant' },
  'ai.subtitle': {
    fr: "Décomposition de l'étape, à partir de vos données",
    en: 'Step decomposition, drawn from your own data',
  },
  'ai.load': { fr: 'Afficher le guidage', en: 'Show guidance' },
  'ai.loading': { fr: 'Génération du guidage…', en: 'Generating guidance…' },
  'ai.confidence': { fr: 'Confiance', en: 'Confidence' },
  'ai.sources': { fr: 'Sources', en: 'Sources' },
  'ai.sourceMissing': { fr: 'Source manquante', en: 'Missing source' },
  'ai.degraded': { fr: 'Mode standard', en: 'Standard mode' },
  'ai.degradedHelp': {
    fr: "Guidage enrichi indisponible : les étapes du workflow restent exécutables.",
    en: 'Enriched guidance unavailable: the workflow steps remain executable.',
  },
  'ai.draft': { fr: 'Brouillon', en: 'Draft' },
  'ai.validateDraft': { fr: 'Valider la décomposition', en: 'Validate the decomposition' },
  'ai.commonMistake': { fr: 'Erreur fréquente', en: 'Common mistake' },
  'ai.example': { fr: 'Exemple', en: 'Example' },
  'ai.ruleViolations': { fr: 'Règles appliquées', en: 'Rules applied' },

  'dashboard.title': { fr: 'Tableau de bord', en: 'Dashboard' },
  'dashboard.assigned': { fr: 'Assignées', en: 'Assigned' },
  'dashboard.inProgress': { fr: 'En cours', en: 'In progress' },
  'dashboard.blocked': { fr: 'Bloquées', en: 'Blocked' },
  'dashboard.submitted': { fr: 'Soumises', en: 'Submitted' },
  'dashboard.overdue': { fr: 'En retard', en: 'Overdue' },
  'dashboard.nextDue': { fr: 'Prochaines échéances', en: 'Next due dates' },

  'quality.title': { fr: 'Pilotage qualité', en: 'Quality oversight' },
  'quality.nonConformities': { fr: 'Non-conformités', en: 'Nonconformities' },
  'quality.open': { fr: 'Ouvertes', en: 'Open' },
  'quality.critical': { fr: 'Critiques', en: 'Critical' },
  'quality.autoDetected': { fr: 'Détectées automatiquement', en: 'Automatically detected' },
  'quality.capas': { fr: 'Actions correctives', en: 'Corrective actions' },
  'quality.awaitingEffectiveness': {
    fr: "En attente de vérification d'efficacité",
    en: 'Awaiting effectiveness check',
  },
  'quality.reopened': { fr: 'Rouvertes', en: 'Reopened' },
  'quality.closed': { fr: 'Clôturées', en: 'Closed' },
  'quality.integrityAlerts': { fr: "Alertes d'intégrité", en: 'Integrity alerts' },

  'audit.title': { fr: "Préparation à l'audit", en: 'Audit readiness' },
  'audit.readiness': { fr: 'Couverture prête', en: 'Coverage ready' },
  'audit.requirement': { fr: 'Exigence opérationnelle', en: 'Operational requirement' },
  'audit.evidenceType': { fr: 'Type de preuve', en: 'Evidence type' },
  'audit.frequency': { fr: 'Fréquence', en: 'Frequency' },
  'audit.responsible': { fr: 'Responsable', en: 'Owner' },
  'audit.evidenceCount': { fr: 'Preuves', en: 'Evidence' },
  'audit.state.ready': { fr: 'Prête', en: 'Ready' },
  'audit.state.in_progress': { fr: 'En cours', en: 'In progress' },
  'audit.state.not_started': { fr: 'Non démarrée', en: 'Not started' },
  'audit.state.no_workflow': { fr: 'Workflow à définir', en: 'Workflow to define' },
  'audit.status': { fr: 'Statut', en: 'Status' },
  'audit.workflow': { fr: 'Workflow', en: 'Workflow' },
  'audit.source.evidence_matrix': { fr: 'Matrice des preuves', en: 'Evidence matrix' },
  'audit.source.workflow': { fr: 'Déduit du workflow', en: 'Derived from workflow' },
  'audit.clausesCovered': {
    fr: '{covered} clause(s) sur {total} couverte(s) par un workflow publié',
    en: '{covered} of {total} clauses covered by a published workflow',
  },

  'workflows.title': { fr: 'Workflows publiés', en: 'Published workflows' },
  'workflows.coverage': { fr: 'Couverture des clauses', en: 'Clause coverage' },
  'workflows.version': { fr: 'Version', en: 'Version' },
  'workflows.steps': { fr: 'Étapes', en: 'Steps' },
  'workflows.implemented': { fr: 'Implémenté', en: 'Implemented' },
  'workflows.planned': { fr: 'À implémenter', en: 'To implement' },

  'offline.pending': {
    fr: '{count} soumission(s) en attente de synchronisation',
    en: '{count} submission(s) awaiting synchronisation',
  },
  'offline.offline': { fr: 'Hors ligne', en: 'Offline' },
  'offline.syncNow': { fr: 'Synchroniser', en: 'Synchronise' },
  'offline.synced': { fr: 'Synchronisé', en: 'Synchronised' },

  'programme.title': { fr: 'Programme de certification', en: 'Certification programme' },
  'programme.driver': { fr: 'Pourquoi ce projet', en: 'Why this project' },
  'programme.kickoff': { fr: 'Lancement', en: 'Kick-off' },
  'programme.target': { fr: 'Certificat visé', en: 'Target certificate' },
  'programme.duration': { fr: 'Durée', en: 'Duration' },
  'programme.months': { fr: '{count} mois', en: '{count} months' },
  'programme.elapsed': { fr: '{days} jours écoulés', en: '{days} days elapsed' },
  'programme.remaining': { fr: '{days} jours restants', en: '{days} days remaining' },
  'programme.scope': { fr: 'Périmètre', en: 'Scope' },
  'programme.sites': {
    fr: '{sites} site(s) · {sampled} audité(s) à la certification initiale',
    en: '{sites} site(s) · {sampled} audited at initial certification',
  },
  'programme.headcount': { fr: '{count} salariés', en: '{count} employees' },
  'programme.phases': { fr: 'Phases', en: 'Phases' },
  'programme.milestones': { fr: 'Jalons', en: 'Milestones' },
  'programme.budget': { fr: 'Charges et coûts', en: 'Effort and cost' },
  'programme.consulting': { fr: 'Conseil externe', en: 'External consulting' },
  'programme.certification': { fr: 'Organisme certificateur', en: 'Certification body' },
  'programme.internalEffort': { fr: 'Charge interne', en: 'Internal effort' },
  'programme.externalCost': { fr: 'Coût externe', en: 'External cost' },
  'programme.totalCost': { fr: 'Coût complet', en: 'Full cost' },
  'programme.days': { fr: '{count} j', en: '{count} d' },
  'programme.effortDays': { fr: '{count} jours-homme', en: '{count} person-days' },
  'programme.status.done': { fr: 'Terminée', en: 'Complete' },
  'programme.status.in_progress': { fr: 'En cours', en: 'In progress' },
  'programme.status.planned': { fr: 'À venir', en: 'Upcoming' },
  'programme.deliverables': { fr: 'Livrables', en: 'Deliverables' },
  'programme.none': {
    fr: 'Aucun programme de certification n’est ouvert pour cette organisation.',
    en: 'No certification programme is open for this organisation.',
  },

  'common.loading': { fr: 'Chargement…', en: 'Loading…' },
  'common.error': { fr: 'Une erreur est survenue', en: 'An error occurred' },
  'common.retry': { fr: 'Réessayer', en: 'Retry' },
  'common.cancel': { fr: 'Annuler', en: 'Cancel' },
  'common.back': { fr: 'Retour', en: 'Back' },
  'common.yes': { fr: 'Oui', en: 'Yes' },
  'common.no': { fr: 'Non', en: 'No' },
  'common.none': { fr: 'Aucun', en: 'None' },

  'phase.gap_analysis': { fr: 'Diagnostic initial', en: 'Gap analysis' },
  'phase.planning': { fr: 'Cadrage et planification', en: 'Scoping and planning' },
  'phase.documentation': { fr: 'Construction du système', en: 'System build-up' },
  'phase.deployment': { fr: 'Déploiement et formation', en: 'Deployment and training' },
  'phase.internal_audit': { fr: 'Audit interne', en: 'Internal audit' },
  'phase.management_review': { fr: 'Revue de direction', en: 'Management review' },
  'phase.stage_1': { fr: 'Audit étape 1', en: 'Stage 1 audit' },
  'phase.stage_2': { fr: 'Audit étape 2', en: 'Stage 2 audit' },
  'phase.certified': { fr: 'Certificat délivré', en: 'Certificate issued' },
} as const satisfies Record<string, Record<Locale, string>>;

export type MessageKey = keyof typeof MESSAGES;
