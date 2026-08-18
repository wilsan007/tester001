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
