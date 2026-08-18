import { localize, type Locale, type LocalizedText } from '@cep/shared';

/**
 * Prompt templates par type d'action — §5.2 de la spécification.
 * Prompt templates per action type — §5.2 of the specification.
 *
 * Un template est un objet enregistré : l'IA ne peut pas en inventer un.
 * Le corps du prompt rappelle explicitement les règles R1/R2/R3 au modèle, mais
 * l'application ne s'en remet jamais au modèle pour les faire respecter : le
 * moteur les vérifie après coup (cf. `rule-enforcement.ts`).
 *
 * Chaque template existe dans les deux langues : le guidage est rédigé dans la
 * langue de l'employé, pas traduit après coup.
 */

export interface PromptTemplate {
  id: string;
  clause: string;
  /** Variables devant être résolues depuis les données du tenant. */
  variables: string[];
  body: LocalizedText;
}

const SHARED_RULES: LocalizedText = {
  fr: `RÈGLES :
- Ne suggérez jamais de nouveau processus, workflow ou exigence
- Basez-vous uniquement sur les objets existants listés ci-dessus
- Ne produisez aucune valeur numérique critique : les seuils sont fournis, citez-les tels quels
- Chaque micro-étape doit citer au moins une source parmi : {allowed_sources}
- Si une information manque, indiquez « À compléter par {assigned_role} »
- Rédigez l'intégralité de la réponse en français`,
  en: `RULES:
- Never suggest a new process, workflow or requirement
- Rely only on the existing objects listed above
- Do not produce any critical numeric value: thresholds are supplied, quote them as given
- Every micro-step must cite at least one source among: {allowed_sources}
- If information is missing, write "To be completed by {assigned_role}"
- Write the entire answer in English`,
};

const OUTPUT_FORMAT: LocalizedText = {
  fr: `FORMAT DE SORTIE (JSON strict) :
{
  "micro_steps": [
    {
      "sub_step": 1,
      "guidance": "...",
      "example": "...",
      "common_mistake": "...",
      "prefill_source": "...",
      "confidence": 0.92
    }
  ],
  "sources_used": ["Process_P001", "NC_2026_034"]
}`,
  en: `OUTPUT FORMAT (strict JSON):
{
  "micro_steps": [
    {
      "sub_step": 1,
      "guidance": "...",
      "example": "...",
      "common_mistake": "...",
      "prefill_source": "...",
      "confidence": 0.92
    }
  ],
  "sources_used": ["Process_P001", "NC_2026_034"]
}`,
};

function template(
  id: string,
  clause: string,
  variables: string[],
  instructions: LocalizedText,
): PromptTemplate {
  return {
    id,
    clause,
    variables: [...variables, 'allowed_sources', 'assigned_role', 'step_title'],
    body: {
      fr: `${instructions.fr}\n\n${SHARED_RULES.fr}\n\n${OUTPUT_FORMAT.fr}`,
      en: `${instructions.en}\n\n${SHARED_RULES.en}\n\n${OUTPUT_FORMAT.en}`,
    },
  };
}

export const PROMPT_TEMPLATES: Record<string, PromptTemplate> = {
  CTX_INTERNAL_FACTORS: template(
    'CTX_INTERNAL_FACTORS',
    '4.1',
    ['user_name', 'site_name', 'action_title', 'action_objective', 'organization_context', 'process_list', 'recent_nc_summary', 'industry'],
    {
      fr: `Contexte : Vous êtes un assistant qualité pour l'employé {user_name} du site {site_name}.
Action assignée : {action_title} — {action_objective}
Contexte organisationnel : {organization_context}
Processus du site : {process_list}
Historique NC récent : {recent_nc_summary}

INSTRUCTION : Décomposez l'étape « {step_title} » en guidage terrain portant sur les
facteurs INTERNES (culture, organisation, compétences, processus) du secteur {industry}.`,
      en: `Context: You are a quality assistant for employee {user_name} at site {site_name}.
Assigned action: {action_title} — {action_objective}
Organisational context: {organization_context}
Site processes: {process_list}
Recent NC history: {recent_nc_summary}

INSTRUCTION: Break the step "{step_title}" down into field guidance covering the
INTERNAL factors (culture, organisation, competence, processes) of the {industry} sector.`,
    },
  ),

  CTX_EXTERNAL_FACTORS: template(
    'CTX_EXTERNAL_FACTORS',
    '4.1',
    ['user_name', 'site_name', 'regulatory_watch', 'market_data', 'industry'],
    {
      fr: `Contexte : Assistant qualité pour {user_name} du site {site_name}, secteur {industry}.
Veille réglementaire disponible : {regulatory_watch}
Données marché disponibles : {market_data}

INSTRUCTION : Décomposez l'étape « {step_title} » en guidage terrain portant sur les
facteurs EXTERNES (marché, réglementation, technologie, climat).`,
      en: `Context: Quality assistant for {user_name} at site {site_name}, {industry} sector.
Available regulatory watch: {regulatory_watch}
Available market data: {market_data}

INSTRUCTION: Break the step "{step_title}" down into field guidance covering the
EXTERNAL factors (market, regulation, technology, climate).`,
    },
  ),

  CTX_CLIMATE_RELEVANCE: template(
    'CTX_CLIMATE_RELEVANCE',
    '4.1',
    ['industry', 'industry_profile', 'site_name'],
    {
      fr: `Contexte : Site {site_name}, secteur {industry}.
Profil d'exposition connu : {industry_profile}

INSTRUCTION : Guidez l'employé pour statuer sur la pertinence du changement
climatique. Rappelez qu'une réponse « non pertinent » exige une justification
écrite, sans jamais indiquer quelle réponse choisir.`,
      en: `Context: Site {site_name}, {industry} sector.
Known exposure profile: {industry_profile}

INSTRUCTION: Guide the employee in deciding whether climate change is relevant.
Remind them that a "not relevant" answer requires a written justification, without
ever indicating which answer to choose.`,
    },
  ),

  PROD_CONTROL: template(
    'PROD_CONTROL',
    '8.5',
    ['production_line', 'control_name', 'frequency', 'expected_parameters', 'last_values', 'recent_nc'],
    {
      fr: `Contexte : Opérateur sur la ligne {production_line}.
Contrôle : {control_name} — Fréquence : {frequency}
Paramètres attendus (source : table controls, valeurs faisant autorité) : {expected_parameters}
Dernières valeurs : {last_values}
NC récentes sur ce paramètre : {recent_nc}

INSTRUCTION : Guidez l'opérateur pour l'étape « {step_title} ».
Rappelez les seuils fournis à l'identique, expliquez la procédure d'exception en
cas de dépassement, et rappelez la dernière valeur pour comparaison.`,
      en: `Context: Operator on line {production_line}.
Control: {control_name} — Frequency: {frequency}
Expected parameters (source: controls table, authoritative values): {expected_parameters}
Latest values: {last_values}
Recent NCs on this parameter: {recent_nc}

INSTRUCTION: Guide the operator through the step "{step_title}".
Quote the supplied thresholds verbatim, explain the exception procedure if they are
exceeded, and recall the last value for comparison.`,
    },
  ),

  PROD_TRACEABILITY: template(
    'PROD_TRACEABILITY',
    '8.5',
    ['batch_history', 'production_line'],
    {
      fr: `Contexte : Ligne {production_line}. Historique de lots : {batch_history}

INSTRUCTION : Guidez l'opérateur pour enregistrer la traçabilité du lot produit et
des lots de matières premières consommés.`,
      en: `Context: Line {production_line}. Batch history: {batch_history}

INSTRUCTION: Guide the operator in recording the traceability of the produced batch
and of the raw material batches consumed.`,
    },
  ),

  NC_DISPOSITION: template(
    'NC_DISPOSITION',
    '8.7',
    ['customer_requirements', 'recent_nc'],
    {
      fr: `Contexte : Exigences client applicables : {customer_requirements}
Non-conformités récentes comparables : {recent_nc}

INSTRUCTION : Guidez l'employé dans le choix de la décision de traitement.
Rappelez que l'acceptation sous concession requiert l'autorisation du client
lorsque des exigences réglementaires ou contractuelles s'appliquent.`,
      en: `Context: Applicable customer requirements: {customer_requirements}
Comparable recent nonconformities: {recent_nc}

INSTRUCTION: Guide the employee in choosing the disposition decision.
Remind them that acceptance under concession requires customer authorisation where
regulatory or contractual requirements apply.`,
    },
  ),

  CAPA_CONTAINMENT: template(
    'CAPA_CONTAINMENT',
    '10.2',
    ['recent_nc', 'procedures'],
    {
      fr: `Contexte : Non-conformités récentes : {recent_nc}
Procédures de confinement existantes : {procedures}

INSTRUCTION : Guidez le responsable pour décrire la réaction immédiate de
confinement déjà réalisée.`,
      en: `Context: Recent nonconformities: {recent_nc}
Existing containment procedures: {procedures}

INSTRUCTION: Guide the manager in describing the immediate containment reaction
already carried out.`,
    },
  ),

  CAPA_ROOT_CAUSE: template(
    'CAPA_ROOT_CAUSE',
    '10.2',
    ['recent_nc', 'process_list'],
    {
      fr: `Contexte : Historique NC : {recent_nc}
Processus concernés : {process_list}

INSTRUCTION : Guidez l'analyse de cause racine (5 Pourquoi, Ishikawa, arbre des
causes). Proposez une piste d'analyse préliminaire fondée sur l'historique, en
précisant que le responsable valide ou modifie.`,
      en: `Context: NC history: {recent_nc}
Processes involved: {process_list}

INSTRUCTION: Guide the root cause analysis (5 Whys, Ishikawa, fault tree). Offer a
preliminary line of analysis based on the history, stating that the manager
validates or amends it.`,
    },
  ),

  LEAD_GEMBA_WALK: template(
    'LEAD_GEMBA_WALK',
    '5.1',
    ['process_list', 'recent_nc'],
    {
      fr: `Contexte : Processus du site : {process_list}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez le directeur de site pour sa visite terrain et la preuve
photographique attendue.`,
      en: `Context: Site processes: {process_list}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the site manager through the field visit and the expected
photographic evidence.`,
    },
  ),

  LEAD_QUALITY_CULTURE: template(
    'LEAD_QUALITY_CULTURE',
    '5.1',
    ['awareness_history', 'policy'],
    {
      fr: `Contexte : Actions de sensibilisation passées : {awareness_history}
Politique qualité en vigueur : {policy}

INSTRUCTION : Guidez la documentation d'une action concrète de promotion de la
culture qualité ou du comportement éthique.`,
      en: `Context: Past awareness activities: {awareness_history}
Quality policy in force: {policy}

INSTRUCTION: Guide the documentation of a concrete action promoting the quality
culture or ethical behaviour.`,
    },
  ),

  RISK_IDENTIFICATION: template(
    'RISK_IDENTIFICATION',
    '6.1',
    ['recent_nc', 'process_list'],
    {
      fr: `Contexte : Historique NC : {recent_nc}
Processus : {process_list}

INSTRUCTION : Guidez l'identification d'un risque opérationnel en repartant des
non-conformités déjà constatées. N'attribuez aucun score : l'évaluation relève de
la matrice configurée par l'organisation.`,
      en: `Context: NC history: {recent_nc}
Processes: {process_list}

INSTRUCTION: Guide the identification of an operational risk starting from the
nonconformities already recorded. Do not assign any score: scoring belongs to the
matrix configured by the organisation.`,
    },
  ),

  // --- Clause 4 : contexte de l'organisation --------------------------------

  STAKEHOLDER_REVIEW: template(
    'STAKEHOLDER_REVIEW',
    '4.2',
    ['stakeholders', 'previous_audit', 'customer_requirements', 'regulatory_watch'],
    {
      fr: `Contexte : Parties intéressées enregistrées : {stakeholders}
Constats du dernier audit : {previous_audit}
Exigences client connues : {customer_requirements}

INSTRUCTION : Guidez le responsable pour l'étape « {step_title} ». Aidez-le à
vérifier si la liste reste à jour et si une exigence a évolué, sans jamais
ajouter de partie intéressée absente des sources.`,
      en: `Context: Registered interested parties: {stakeholders}
Findings from the last audit: {previous_audit}
Known customer requirements: {customer_requirements}

INSTRUCTION: Guide the manager through the step "{step_title}". Help them check
whether the list is still current and whether a requirement has changed, without
ever adding an interested party absent from the sources.`,
    },
  ),

  SCOPE_BOUNDARIES: template(
    'SCOPE_BOUNDARIES',
    '4.3',
    ['scope', 'process_list', 'organization_context'],
    {
      fr: `Contexte : Périmètre en vigueur : {scope}
Processus du site : {process_list}
Contexte organisationnel : {organization_context}

INSTRUCTION : Guidez la description des frontières du périmètre pour l'étape
« {step_title} ». Rappelez qu'une exclusion doit être justifiée et ne peut porter
que sur une exigence sans effet sur la conformité du produit ou du service.`,
      en: `Context: Scope in force: {scope}
Site processes: {process_list}
Organisational context: {organization_context}

INSTRUCTION: Guide the description of the scope boundaries for the step
"{step_title}". Recall that an exclusion must be justified and may only cover a
requirement with no effect on product or service conformity.`,
    },
  ),

  PROCESS_MAPPING: template(
    'PROCESS_MAPPING',
    '4.4',
    ['process_list', 'organization_context', 'indicator_history', 'recent_nc'],
    {
      fr: `Contexte : Processus déclarés : {process_list}
Organisation : {organization_context}
Historique des indicateurs : {indicator_history}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez le propriétaire de processus pour l'étape « {step_title} ».
Aidez-le à énoncer entrées, sorties, interactions et critères de maîtrise à partir
des seuls éléments listés ci-dessus.`,
      en: `Context: Declared processes: {process_list}
Organisation: {organization_context}
Indicator history: {indicator_history}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the process owner through the step "{step_title}". Help them
state inputs, outputs, interactions and control criteria using only the elements
listed above.`,
    },
  ),

  // --- Clause 5 : leadership ------------------------------------------------

  POLICY_DISTRIBUTION: template(
    'POLICY_DISTRIBUTION',
    '5.2',
    ['policy', 'document_register', 'awareness_history'],
    {
      fr: `Contexte : Politique qualité en vigueur : {policy}
Registre documentaire : {document_register}
Actions de sensibilisation passées : {awareness_history}

INSTRUCTION : Guidez la vérification demandée à l'étape « {step_title} » :
accessibilité de la politique, correspondance de version, et compréhension réelle
par le personnel interrogé.`,
      en: `Context: Quality policy in force: {policy}
Document register: {document_register}
Past awareness activities: {awareness_history}

INSTRUCTION: Guide the check requested at step "{step_title}": policy
accessibility, version match, and the actual understanding of the staff
questioned.`,
    },
  ),

  RACI_ASSIGNMENT: template(
    'RACI_ASSIGNMENT',
    '5.3',
    ['raci', 'process_list', 'organization_context'],
    {
      fr: `Contexte : Matrice des responsabilités : {raci}
Processus : {process_list}
Organisation : {organization_context}

INSTRUCTION : Guidez la revue des rôles et autorités pour l'étape
« {step_title} ». Aidez à repérer les responsabilités non couvertes ; n'inventez
aucun poste ni aucune nomination.`,
      en: `Context: Responsibility matrix: {raci}
Processes: {process_list}
Organisation: {organization_context}

INSTRUCTION: Guide the review of roles and authorities for the step
"{step_title}". Help spot uncovered responsibilities; do not invent any position
or appointment.`,
    },
  ),

  // --- Clause 6 : planification ---------------------------------------------

  OBJECTIVE_SMART: template(
    'OBJECTIVE_SMART',
    '6.2',
    ['policy', 'objectives', 'indicator_history'],
    {
      fr: `Contexte : Politique qualité : {policy}
Objectifs de l'exercice précédent : {objectives}
Historique des indicateurs : {indicator_history}

INSTRUCTION : Guidez la formulation de l'objectif à l'étape « {step_title} » :
spécifique, mesurable, atteignable, réaliste, temporel. Ne proposez aucune valeur
cible : elle relève de la décision de l'organisation.`,
      en: `Context: Quality policy: {policy}
Previous year's objectives: {objectives}
Indicator history: {indicator_history}

INSTRUCTION: Guide the wording of the objective at step "{step_title}": specific,
measurable, achievable, realistic, time-bound. Do not propose any target value:
that is the organisation's decision.`,
    },
  ),

  CHANGE_IMPACT: template(
    'CHANGE_IMPACT',
    '6.3',
    ['change_requests', 'process_list', 'document_register', 'recent_nc'],
    {
      fr: `Contexte : Demandes de changement en cours : {change_requests}
Processus : {process_list}
Documents concernés : {document_register}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez l'analyse d'impact à l'étape « {step_title} ». Aidez à
recenser les processus, documents et compétences touchés, ainsi que les risques
introduits, à partir des seules données listées.`,
      en: `Context: Change requests in progress: {change_requests}
Processes: {process_list}
Documents concerned: {document_register}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the impact analysis at step "{step_title}". Help list the
processes, documents and competences affected, and the risks introduced, using
only the data listed.`,
    },
  ),

  // --- Clause 7 : support ---------------------------------------------------

  RESOURCE_NEEDS: template(
    'RESOURCE_NEEDS',
    '7.1',
    ['resource_plan', 'process_list', 'objectives'],
    {
      fr: `Contexte : Plan de ressources en vigueur : {resource_plan}
Processus : {process_list}
Objectifs de la période : {objectives}

INSTRUCTION : Guidez le recensement des besoins en ressources à l'étape
« {step_title} » : personnel, infrastructure, environnement de travail,
équipements de surveillance et de mesure.`,
      en: `Context: Resource plan in force: {resource_plan}
Processes: {process_list}
Objectives for the period: {objectives}

INSTRUCTION: Guide the identification of resource needs at step "{step_title}":
people, infrastructure, work environment, monitoring and measuring equipment.`,
    },
  ),

  COMPETENCY_GAP: template(
    'COMPETENCY_GAP',
    '7.2',
    ['competency_matrix', 'training_history', 'recent_nc'],
    {
      fr: `Contexte : Matrice des compétences : {competency_matrix}
Formations réalisées : {training_history}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez l'analyse des écarts de compétence à l'étape
« {step_title} ». Rapprochez les écarts des non-conformités déjà constatées.
N'inventez ni durée de formation ni organisme.`,
      en: `Context: Competence matrix: {competency_matrix}
Training delivered: {training_history}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the competence gap analysis at step "{step_title}". Relate the
gaps to the nonconformities already recorded. Do not invent training durations or
providers.`,
    },
  ),

  AWARENESS_ACTIVITY: template(
    'AWARENESS_ACTIVITY',
    '7.3',
    ['awareness_history', 'recent_nc', 'policy'],
    {
      fr: `Contexte : Sensibilisations passées : {awareness_history}
Non-conformités récentes : {recent_nc}
Politique qualité : {policy}

INSTRUCTION : Guidez la documentation de l'activité de sensibilisation à l'étape
« {step_title} ». Rappelez que la prise de conscience couvre la politique, la
contribution de chacun, la culture qualité, le comportement éthique et les
conséquences des écarts.`,
      en: `Context: Past awareness activities: {awareness_history}
Recent nonconformities: {recent_nc}
Quality policy: {policy}

INSTRUCTION: Guide the documentation of the awareness activity at step
"{step_title}". Recall that awareness covers the policy, each person's
contribution, the quality culture, ethical behaviour and the consequences of
deviations.`,
    },
  ),

  COMMUNICATION_PLAN: template(
    'COMMUNICATION_PLAN',
    '7.4',
    ['communication_plan', 'stakeholders', 'policy'],
    {
      fr: `Contexte : Plan de communication en vigueur : {communication_plan}
Parties intéressées : {stakeholders}
Politique qualité : {policy}

INSTRUCTION : Guidez la préparation de la communication à l'étape
« {step_title} » : sur quoi, quand, avec qui et par quel canal.`,
      en: `Context: Communication plan in force: {communication_plan}
Interested parties: {stakeholders}
Quality policy: {policy}

INSTRUCTION: Guide the preparation of the communication at step "{step_title}":
on what, when, with whom and through which channel.`,
    },
  ),

  DOCUMENT_REVIEW: template(
    'DOCUMENT_REVIEW',
    '7.5',
    ['document_register', 'regulatory_watch', 'recent_nc'],
    {
      fr: `Contexte : Registre documentaire : {document_register}
Veille réglementaire : {regulatory_watch}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez le contrôle documentaire à l'étape « {step_title} » :
identification de la version, comparaison avec la version approuvée, et points à
vérifier lors de la revue périodique.`,
      en: `Context: Document register: {document_register}
Regulatory watch: {regulatory_watch}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the document check at step "{step_title}": version
identification, comparison with the approved version, and the points to verify
during the periodic review.`,
    },
  ),

  // --- Clause 8 : opération -------------------------------------------------

  OPERATIONAL_CRITERIA: template(
    'OPERATIONAL_CRITERIA',
    '8.1',
    ['process_list', 'customer_requirements', 'expected_parameters'],
    {
      fr: `Contexte : Processus : {process_list}
Exigences client : {customer_requirements}
Paramètres enregistrés : {expected_parameters}

INSTRUCTION : Guidez la définition des critères d'acceptation à l'étape
« {step_title} ». Citez les paramètres enregistrés sans les modifier et signalez
toute exigence client spécifique à intégrer.`,
      en: `Context: Processes: {process_list}
Customer requirements: {customer_requirements}
Recorded parameters: {expected_parameters}

INSTRUCTION: Guide the definition of acceptance criteria at step "{step_title}".
Quote the recorded parameters unchanged and point out any specific customer
requirement to include.`,
    },
  ),

  REQUIREMENTS_REVIEW: template(
    'REQUIREMENTS_REVIEW',
    '8.2',
    ['customer_requirements', 'regulatory_watch', 'process_list'],
    {
      fr: `Contexte : Exigences client connues : {customer_requirements}
Veille réglementaire : {regulatory_watch}
Capacités des processus : {process_list}

INSTRUCTION : Guidez la revue des exigences à l'étape « {step_title} ». Aidez à
distinguer les exigences exprimées, celles non formulées mais nécessaires, et les
exigences légales applicables.`,
      en: `Context: Known customer requirements: {customer_requirements}
Regulatory watch: {regulatory_watch}
Process capabilities: {process_list}

INSTRUCTION: Guide the requirements review at step "{step_title}". Help
distinguish stated requirements, those not stated but necessary, and applicable
statutory requirements.`,
    },
  ),

  DESIGN_CONTROL: template(
    'DESIGN_CONTROL',
    '8.3',
    ['design_inputs', 'customer_requirements', 'regulatory_watch'],
    {
      fr: `Contexte : Entrées de conception enregistrées : {design_inputs}
Exigences client : {customer_requirements}
Veille réglementaire : {regulatory_watch}

INSTRUCTION : Guidez la revue de conception à l'étape « {step_title} ». Aidez à
rapprocher chaque sortie de conception de l'entrée qui la justifie.`,
      en: `Context: Recorded design inputs: {design_inputs}
Customer requirements: {customer_requirements}
Regulatory watch: {regulatory_watch}

INSTRUCTION: Guide the design review at step "{step_title}". Help match each
design output to the input that justifies it.`,
    },
  ),

  SUPPLIER_EVALUATION: template(
    'SUPPLIER_EVALUATION',
    '8.4',
    ['supplier_register', 'recent_nc', 'customer_requirements'],
    {
      fr: `Contexte : Registre fournisseurs : {supplier_register}
Non-conformités récentes : {recent_nc}
Exigences client applicables : {customer_requirements}

INSTRUCTION : Guidez l'évaluation du fournisseur à l'étape « {step_title} ».
Rappelez les critères déjà enregistrés ; ne proposez aucun seuil de performance.`,
      en: `Context: Supplier register: {supplier_register}
Recent nonconformities: {recent_nc}
Applicable customer requirements: {customer_requirements}

INSTRUCTION: Guide the supplier evaluation at step "{step_title}". Recall the
criteria already recorded; do not propose any performance threshold.`,
    },
  ),

  RELEASE_VERIFICATION: template(
    'RELEASE_VERIFICATION',
    '8.6',
    ['batch_history', 'release_criteria', 'recent_nc'],
    {
      fr: `Contexte : Historique de lots : {batch_history}
Critères de libération enregistrés : {release_criteria}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez la vérification avant libération à l'étape « {step_title} ».
Rappelez que la libération suppose que toutes les dispositions planifiées ont été
satisfaites.`,
      en: `Context: Batch history: {batch_history}
Recorded release criteria: {release_criteria}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the pre-release verification at step "{step_title}". Recall
that release assumes all planned arrangements have been satisfactorily
completed.`,
    },
  ),

  // --- Clause 9 : évaluation des performances -------------------------------

  MONITORING_INDICATORS: template(
    'MONITORING_INDICATORS',
    '9.1',
    ['indicator_history', 'objectives', 'recent_nc'],
    {
      fr: `Contexte : Historique des indicateurs : {indicator_history}
Objectifs en vigueur : {objectives}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez la saisie et l'analyse à l'étape « {step_title} ». Aidez à
comparer la valeur de la période à l'historique. Ne calculez ni ne proposez aucune
cible : elle est enregistrée par l'organisation.`,
      en: `Context: Indicator history: {indicator_history}
Objectives in force: {objectives}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the entry and analysis at step "{step_title}". Help compare
the period's value with the history. Do not compute or propose any target: it is
recorded by the organisation.`,
    },
  ),

  AUDIT_PREPARATION: template(
    'AUDIT_PREPARATION',
    '9.2',
    ['audit_plan', 'process_list', 'recent_nc', 'document_register'],
    {
      fr: `Contexte : Programme d'audit : {audit_plan}
Processus à auditer : {process_list}
Non-conformités récentes : {recent_nc}
Documents applicables : {document_register}

INSTRUCTION : Guidez la préparation de l'audit à l'étape « {step_title} » :
points à examiner, documents à consulter, personnes à rencontrer. Restez dans le
périmètre du programme d'audit enregistré.`,
      en: `Context: Audit programme: {audit_plan}
Processes to audit: {process_list}
Recent nonconformities: {recent_nc}
Applicable documents: {document_register}

INSTRUCTION: Guide the audit preparation at step "{step_title}": points to
examine, documents to consult, people to meet. Stay within the scope of the
recorded audit programme.`,
    },
  ),

  AUDIT_FINDING: template(
    'AUDIT_FINDING',
    '9.2',
    ['audit_plan', 'recent_nc', 'process_list'],
    {
      fr: `Contexte : Programme d'audit : {audit_plan}
Non-conformités récentes : {recent_nc}
Processus audité : {process_list}

INSTRUCTION : Guidez l'enregistrement d'un constat à l'étape « {step_title} ».
Rappelez qu'un constat s'appuie sur une preuve observée et se rattache à une
exigence du périmètre. Ne qualifiez pas vous-même la gravité.`,
      en: `Context: Audit programme: {audit_plan}
Recent nonconformities: {recent_nc}
Audited process: {process_list}

INSTRUCTION: Guide the recording of a finding at step "{step_title}". Recall that
a finding rests on observed evidence and relates to a requirement in scope. Do not
grade the severity yourself.`,
    },
  ),

  MGMT_REVIEW_INPUTS: template(
    'MGMT_REVIEW_INPUTS',
    '9.3',
    ['management_review_history', 'indicator_history', 'audit_plan', 'recent_nc'],
    {
      fr: `Contexte : Revues de direction précédentes : {management_review_history}
Indicateurs : {indicator_history}
Programme d'audit : {audit_plan}
Non-conformités récentes : {recent_nc}

INSTRUCTION : Guidez la préparation des entrées de revue à l'étape
« {step_title} ». Signalez les entrées pour lesquelles la plateforme ne détient
aucune donnée, afin qu'elles soient complétées manuellement.`,
      en: `Context: Previous management reviews: {management_review_history}
Indicators: {indicator_history}
Audit programme: {audit_plan}
Recent nonconformities: {recent_nc}

INSTRUCTION: Guide the preparation of the review inputs at step "{step_title}".
Flag the inputs for which the platform holds no data, so that they are completed
manually.`,
    },
  ),

  // --- Clause 10 : amélioration ---------------------------------------------

  IMPROVEMENT_OPPORTUNITY: template(
    'IMPROVEMENT_OPPORTUNITY',
    '10.1',
    ['improvement_register', 'recent_nc', 'indicator_history', 'process_list'],
    {
      fr: `Contexte : Registre des améliorations : {improvement_register}
Non-conformités récentes : {recent_nc}
Indicateurs : {indicator_history}
Processus : {process_list}

INSTRUCTION : Guidez l'instruction de l'opportunité à l'étape « {step_title} ».
Aidez à rattacher l'opportunité à une source réelle et à évaluer le bénéfice
attendu sans chiffrer vous-même le gain.`,
      en: `Context: Improvement register: {improvement_register}
Recent nonconformities: {recent_nc}
Indicators: {indicator_history}
Processes: {process_list}

INSTRUCTION: Guide the assessment of the opportunity at step "{step_title}". Help
tie the opportunity to a real source and evaluate the expected benefit without
quantifying the gain yourself.`,
    },
  ),

  SYSTEM_IMPROVEMENT: template(
    'SYSTEM_IMPROVEMENT',
    '10.3',
    ['indicator_history', 'objectives', 'management_review_history', 'improvement_register'],
    {
      fr: `Contexte : Indicateurs : {indicator_history}
Objectifs : {objectives}
Décisions de revue de direction : {management_review_history}
Registre des améliorations : {improvement_register}

INSTRUCTION : Guidez l'évaluation de l'amélioration continue à l'étape
« {step_title} ». Aidez à relier la progression constatée aux décisions déjà
prises, y compris celles portant sur les technologies émergentes.`,
      en: `Context: Indicators: {indicator_history}
Objectives: {objectives}
Management review decisions: {management_review_history}
Improvement register: {improvement_register}

INSTRUCTION: Guide the evaluation of continual improvement at step
"{step_title}". Help connect the observed progression to the decisions already
taken, including those about emerging technologies.`,
    },
  ),
};

export function getPromptTemplate(id: string): PromptTemplate | undefined {
  return PROMPT_TEMPLATES[id];
}

/** Substitue les variables `{nom}` par leur valeur résolue, dans la langue voulue. */
export function renderPrompt(
  template: PromptTemplate,
  variables: Record<string, string>,
  locale: Locale,
): string {
  return localize(template.body, locale).replace(
    /\{([a-z_]+)\}/g,
    (match, key: string) => variables[key] ?? match,
  );
}
