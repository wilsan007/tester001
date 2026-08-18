import type { Locale } from '@cep/shared';
import { useI18n } from '../i18n/I18nProvider.js';

const LABELS: Record<Locale, string> = { fr: 'Français', en: 'English' };

/** Bascule de langue disponible sur toutes les pages. */
export function LanguageSwitcher(): JSX.Element {
  const { locale, setLocale, locales, t } = useI18n();

  return (
    <div className="flex items-center gap-1" role="group" aria-label={t('nav.language')}>
      {locales.map((candidate) => (
        <button
          key={candidate}
          type="button"
          onClick={() => setLocale(candidate)}
          aria-pressed={candidate === locale}
          className={`rounded-md px-2.5 py-1 text-xs font-semibold uppercase transition ${
            candidate === locale
              ? 'bg-brand-500 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
          title={LABELS[candidate]}
        >
          {candidate}
        </button>
      ))}
    </div>
  );
}
