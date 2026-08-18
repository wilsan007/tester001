import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_LOCALE, LOCALES, localeSchema, negotiateLocale, type Locale } from '@cep/shared';
import { MESSAGES, type MessageKey } from './messages.js';

const STORAGE_KEY = 'cep.locale';

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Traduit une clé du dictionnaire, avec substitution `{variable}`. */
  t: (key: MessageKey, values?: Record<string, string | number>) => string;
  /** Formate une date dans la locale courante. */
  formatDate: (iso: string | null | undefined, withTime?: boolean) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  locales: readonly Locale[];
}

const I18nContext = createContext<I18nContextValue | null>(null);

function initialLocale(): Locale {
  const stored = localeSchema.safeParse(
    typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY),
  );
  if (stored.success) return stored.data;
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  return negotiateLocale(navigator.languages?.join(',') ?? navigator.language);
}

const INTL_LOCALES: Record<Locale, string> = { fr: 'fr-FR', en: 'en-GB' };

export function I18nProvider({ children }: { children: ReactNode }): JSX.Element {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    document.documentElement.lang = next;
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const t = (key: MessageKey, values: Record<string, string | number> = {}): string => {
      const entry = MESSAGES[key];
      const template = entry[locale] ?? entry[DEFAULT_LOCALE];
      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in values ? String(values[name]) : match,
      );
    };

    const formatDate = (iso: string | null | undefined, withTime = false): string => {
      if (!iso) return '—';
      return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
        dateStyle: 'medium',
        ...(withTime ? { timeStyle: 'short' } : {}),
      }).format(new Date(iso));
    };

    const formatNumber = (numberValue: number, options?: Intl.NumberFormatOptions): string =>
      new Intl.NumberFormat(INTL_LOCALES[locale], options).format(numberValue);

    return { locale, setLocale, t, formatDate, formatNumber, locales: LOCALES };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n doit être utilisé dans un I18nProvider');
  return context;
}
