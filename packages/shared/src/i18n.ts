import { z } from 'zod';

/**
 * Internationalisation — français / anglais.
 * Internationalisation — French / English.
 *
 * Toute chaîne destinée à un humain (message d'erreur, libellé d'étape, guidage
 * IA, libellé de tableau de bord) est portée par un `LocalizedText`. Le serveur
 * négocie la langue par requête ; aucune chaîne visible n'est codée en dur dans
 * une seule langue.
 */

export const localeSchema = z.enum(['fr', 'en']);
export type Locale = z.infer<typeof localeSchema>;
export const LOCALES = localeSchema.options;
export const DEFAULT_LOCALE: Locale = 'fr';

/** Texte disponible dans chaque langue supportée. */
export type LocalizedText = Record<Locale, string>;

export const localizedTextSchema: z.ZodType<LocalizedText> = z.union([
  z.object({ fr: z.string().min(1), en: z.string().min(1) }),
  // Une chaîne simple est admise pour les valeurs identiques dans les deux
  // langues (codes, références, unités) et dupliquée à la lecture.
  z.string().min(1).transform((value) => ({ fr: value, en: value })),
]);

/** Construit un `LocalizedText` à partir des deux variantes. */
export function localized(fr: string, en: string): LocalizedText {
  return { fr, en };
}

/** Résout un `LocalizedText` dans la langue demandée. */
export function localize(text: LocalizedText, locale: Locale): string {
  return text[locale] ?? text[DEFAULT_LOCALE];
}

/** Résout récursivement toutes les valeurs `LocalizedText` d'une structure. */
export function localizeDeep<T>(value: T, locale: Locale): unknown {
  if (Array.isArray(value)) return value.map((item) => localizeDeep(item, locale));
  if (value === null || typeof value !== 'object') return value;

  const record = value as Record<string, unknown>;
  if (isLocalizedText(record)) return localize(record as LocalizedText, locale);

  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(record)) {
    output[key] = localizeDeep(item, locale);
  }
  return output;
}

export function isLocalizedText(value: unknown): value is LocalizedText {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length === LOCALES.length &&
    LOCALES.every((locale) => typeof (value as Record<string, unknown>)[locale] === 'string')
  );
}

/**
 * Négociation de langue à partir d'un en-tête `Accept-Language`.
 * Exemple : « en-GB,en;q=0.9,fr;q=0.8 » → `en`.
 */
export function negotiateLocale(
  acceptLanguage: string | undefined | null,
  explicit?: string | null,
): Locale {
  const forced = localeSchema.safeParse(explicit);
  if (forced.success) return forced.data;
  if (!acceptLanguage) return DEFAULT_LOCALE;

  const ranked = acceptLanguage
    .split(',')
    .map((part) => {
      const [tag = '', ...parameters] = part.trim().split(';');
      const quality = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.startsWith('q='));
      return {
        language: tag.trim().toLowerCase().split('-')[0] ?? '',
        quality: quality ? Number(quality.slice(2)) : 1,
      };
    })
    .filter((entry) => entry.language.length > 0)
    .sort((a, b) => b.quality - a.quality);

  for (const entry of ranked) {
    const parsed = localeSchema.safeParse(entry.language);
    if (parsed.success) return parsed.data;
  }
  return DEFAULT_LOCALE;
}
