import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { AiGuidanceRequest, AiProvider, AiProviderResponse, MicroStep } from '@cep/shared';
import { getPromptTemplate, renderPrompt } from '../prompt-templates.js';

/**
 * Implémentation `AIProvider` adossée à l'API Messages de Claude.
 *
 * Le contrat de sortie est verrouillé par un schéma structuré : le modèle ne peut
 * répondre qu'avec des micro-étapes et des sources. Les règles R2 et R3 sont
 * malgré tout revérifiées côté serveur (`rule-enforcement.ts`) — le prompt ne
 * fait jamais autorité sur les seuils ni sur les sources.
 */

const guidanceOutputSchema = z.object({
  micro_steps: z
    .array(
      z.object({
        sub_step: z.number().int().positive(),
        guidance: z.string(),
        example: z.string(),
        common_mistake: z.string(),
        prefill_source: z.string().nullable(),
        confidence: z.number().min(0).max(1),
      }),
    )
    .min(1),
  sources_used: z.array(z.string()),
});

export interface AnthropicProviderOptions {
  apiKey?: string;
  model?: string;
  /** Budget de sortie volontairement serré : le guidage terrain est court et
   *  doit tenir dans le SLA de 5 s imposé au §5.3. */
  maxTokens?: number;
}

export class AnthropicAiProvider implements AiProvider {
  readonly name = 'anthropic';

  private readonly client: Anthropic;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(options: AnthropicProviderOptions = {}) {
    this.client = options.apiKey ? new Anthropic({ apiKey: options.apiKey }) : new Anthropic();
    this.model = options.model ?? 'claude-opus-5';
    this.maxTokens = options.maxTokens ?? 4000;
  }

  async generate(request: AiGuidanceRequest, signal: AbortSignal): Promise<AiProviderResponse> {
    const template = getPromptTemplate(request.promptTemplate);
    if (!template) {
      // R1 : un template inconnu signifie une demande hors référentiel.
      throw new Error(`Unknown prompt template: ${request.promptTemplate}`);
    }

    const prompt = renderPrompt(
      template,
      { ...request.variables, allowed_sources: request.allowedSources.join(', ') },
      request.locale,
    );

    const thresholds = Object.entries(request.authoritativeThresholds)
      .map(([key, value]) => `${key} = ${value}`)
      .join(', ');

    const system = (
      request.locale === 'fr'
        ? [
            "Vous assistez un employé de terrain dans l'exécution d'un workflow qualité déjà défini.",
            "Vous ne créez jamais de workflow, de procédure, d'exigence ni de seuil.",
            thresholds.length > 0
              ? `Seuils faisant autorité, à citer sans les modifier : ${thresholds}.`
              : "Aucun seuil numérique n'est applicable : n'en produisez aucun.",
            `Sources citables : ${request.allowedSources.join(', ') || 'aucune'}.`,
            'Répondez en français, dans un style direct et opérationnel.',
          ]
        : [
            'You are assisting a field employee executing an already-defined quality workflow.',
            'You never create a workflow, a procedure, a requirement or a threshold.',
            thresholds.length > 0
              ? `Authoritative thresholds, to be quoted unchanged: ${thresholds}.`
              : 'No numeric threshold applies: do not produce any.',
            `Citable sources: ${request.allowedSources.join(', ') || 'none'}.`,
            'Answer in English, in a direct and operational style.',
          ]
    ).join('\n');

    const response = await this.client.messages.parse(
      {
        model: this.model,
        max_tokens: this.maxTokens,
        system,
        messages: [{ role: 'user', content: prompt }],
        output_config: {
          format: zodOutputFormat(guidanceOutputSchema),
          effort: 'low',
        },
      },
      { signal },
    );

    const parsed = response.parsed_output;
    if (!parsed) {
      throw new Error('AI response does not match the structured output contract');
    }

    const microSteps: MicroStep[] = parsed.micro_steps.map((item) => ({
      subStep: item.sub_step,
      guidance: item.guidance,
      example: item.example,
      commonMistake: item.common_mistake,
      prefillSource: item.prefill_source,
      prefillValue: null,
      confidence: item.confidence,
    }));

    return {
      microSteps,
      sourcesUsed: parsed.sources_used,
      model: response.model,
      promptTokens: response.usage.input_tokens,
      completionTokens: response.usage.output_tokens,
    };
  }
}
