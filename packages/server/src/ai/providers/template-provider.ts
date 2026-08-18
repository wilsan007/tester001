import {
  localize,
  type AiGuidanceRequest,
  type AiProvider,
  type AiProviderResponse,
  type Locale,
  type LocalizedText,
  type MicroStep,
} from '@cep/shared';

/**
 * Fournisseur déterministe fondé sur les templates statiques.
 * Deterministic provider built on the static templates.
 *
 * Il constitue à la fois le mode par défaut hors ligne et le filet de sécurité
 * exigé par la règle R6 : le guidage produit ne contient que des informations
 * déjà présentes dans la base du tenant, ce qui le rend directement opposable
 * sans revue humaine supplémentaire.
 */

const COPY = {
  fillFromField: {
    fr: (title: string) => `Renseignez « ${title} » à partir de vos constats de terrain.`,
    en: (title: string) => `Complete "${title}" from your own field observations.`,
  },
  takeTime: {
    fr: (title: string) =>
      `Prenez le temps de renseigner « ${title} » avec vos propres constats de terrain.`,
    en: (title: string) => `Take the time to complete "${title}" with your own field observations.`,
  },
  thresholds: {
    fr: (list: string) =>
      `Valeurs de référence enregistrées pour ce contrôle : ${list}. Comparez votre relevé à ces valeurs avant de valider.`,
    en: (list: string) =>
      `Reference values recorded for this control: ${list}. Compare your reading against them before validating.`,
  },
  contextItem: {
    fr: (source: string, summary: string) => `Élément de contexte disponible (${source}) : ${summary}`,
    en: (source: string, summary: string) => `Available context item (${source}): ${summary}`,
  },
  ncMistake: {
    fr: "Ne recopiez pas la non-conformité passée : vérifiez si elle est toujours d'actualité.",
    en: 'Do not copy the past nonconformity: check whether it is still current.',
  },
  missingInfo: {
    fr: (role: string) =>
      `Si une information vous manque, indiquez « À compléter par ${role} » plutôt que de laisser le champ vide.`,
    en: (role: string) =>
      `If information is missing, write "To be completed by ${role}" rather than leaving the field empty.`,
  },
  emptyFieldMistake: {
    fr: "Laisser un champ obligatoire vide bloque la soumission de l'action.",
    en: 'Leaving a mandatory field empty blocks the submission of the action.',
  },
} as const;

function pick(text: LocalizedText, locale: Locale): string {
  return localize(text, locale);
}

/** Libellés des bornes d'un contrôle. Les valeurs, elles, viennent de la base. */
const THRESHOLD_LABELS: Record<string, LocalizedText> = {
  min: { fr: 'minimum', en: 'minimum' },
  max: { fr: 'maximum', en: 'maximum' },
  target: { fr: 'cible', en: 'target' },
};

function thresholdLabel(key: string, locale: Locale): string {
  const label = THRESHOLD_LABELS[key];
  return label ? localize(label, locale) : key;
}

export class TemplateAiProvider implements AiProvider {
  readonly name = 'static-template';

  async generate(request: AiGuidanceRequest): Promise<AiProviderResponse> {
    const locale = request.locale;
    const microSteps: MicroStep[] = [];
    const sourcesUsed: string[] = [];

    const stepTitle =
      request.variables['step_title'] ?? (locale === 'fr' ? 'cette étape' : 'this step');
    const instruction = request.variables['step_instruction'] ?? '';
    const assignedRole = request.variables['assigned_role'] ?? (locale === 'fr' ? 'responsable' : 'the manager');

    microSteps.push({
      subStep: 1,
      guidance: instruction
        ? `${instruction} ${COPY.takeTime[locale](stepTitle)}`
        : COPY.fillFromField[locale](stepTitle),
      example: request.variables['context_example'] ?? '',
      commonMistake: '',
      prefillSource: null,
      prefillValue: null,
      confidence: 0.7,
    });

    // Rappel des seuils : valeurs lues en base, jamais générées (R2).
    const thresholdEntries = Object.entries(request.authoritativeThresholds);
    if (thresholdEntries.length > 0) {
      const list = thresholdEntries
        .map(([key, value]) => `${thresholdLabel(key, locale)} = ${value}`)
        .join(', ');
      microSteps.push({
        subStep: microSteps.length + 1,
        guidance: COPY.thresholds[locale](list),
        example: '',
        commonMistake: '',
        prefillSource: 'control_thresholds',
        prefillValue: null,
        confidence: 0.95,
      });
      if (request.allowedSources.includes('control_thresholds')) {
        sourcesUsed.push('control_thresholds');
      }
    }

    // Contexte tenant : chaque source autorisée devient une micro-étape citée.
    for (const source of request.allowedSources) {
      const summary = request.variables[`source_${source}`];
      if (!summary) continue;
      if (source === 'control_thresholds') continue;

      microSteps.push({
        subStep: microSteps.length + 1,
        guidance: COPY.contextItem[locale](source, summary),
        example: '',
        commonMistake: source === 'recent_nc' ? pick(COPY.ncMistake, locale) : '',
        prefillSource: source,
        prefillValue: null,
        confidence: 0.8,
      });
      sourcesUsed.push(source);
    }

    microSteps.push({
      subStep: microSteps.length + 1,
      guidance: COPY.missingInfo[locale](assignedRole),
      example: '',
      commonMistake: pick(COPY.emptyFieldMistake, locale),
      prefillSource: null,
      prefillValue: null,
      confidence: 0.9,
    });

    return {
      microSteps,
      sourcesUsed,
      model: 'template-v1',
      promptTokens: 0,
      completionTokens: 0,
    };
  }
}
