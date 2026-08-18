import { useI18n } from '../i18n/I18nProvider.js';
import { isSupervisorRole, useSession } from '../store/session.js';
import type { GuidanceResponse } from '../api/types.js';

interface Props {
  guidance: GuidanceResponse | undefined;
  isLoading: boolean;
  onLoad: () => void;
  onValidate: () => void;
  isValidating: boolean;
}

/**
 * Panneau « Assistant terrain ».
 *
 * Affiche la décomposition de l'étape, ses sources, et l'état des règles R1-R6 :
 * mode dégradé, brouillon en attente de validation, badge « Source manquante ».
 */
export function GuidancePanel({
  guidance,
  isLoading,
  onLoad,
  onValidate,
  isValidating,
}: Props): JSX.Element {
  const { t, formatNumber } = useI18n();
  const role = useSession((state) => state.user?.role);

  return (
    <section className="card border-brand-100 bg-brand-50/40">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h3 className="text-sm font-semibold text-brand-700">{t('ai.title')}</h3>
          <p className="text-xs text-slate-500">{t('ai.subtitle')}</p>
        </div>

        {guidance ? (
          <span className="badge bg-white text-slate-600">
            {t('ai.confidence')} {formatNumber(guidance.confidence, { style: 'percent' })}
          </span>
        ) : null}

        {!guidance ? (
          <button type="button" className="btn-secondary !min-h-0 !py-1.5" onClick={onLoad} disabled={isLoading}>
            {isLoading ? t('ai.loading') : t('ai.load')}
          </button>
        ) : null}
      </div>

      {guidance ? (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            {guidance.guidance.degraded ? (
              <span className="badge bg-amber-100 text-amber-800">{t('ai.degraded')}</span>
            ) : null}
            {guidance.guidance.status === 'draft' ? (
              <span className="badge bg-slate-200 text-slate-700">{t('ai.draft')}</span>
            ) : null}
            {guidance.sourceMissing ? (
              <span className="badge bg-red-100 text-red-800">{t('ai.sourceMissing')}</span>
            ) : null}
            {guidance.sources.map((source) => (
              <span key={source} className="badge bg-white text-slate-600">
                {source}
              </span>
            ))}
          </div>

          {guidance.guidance.degraded ? (
            <p className="text-sm text-slate-600">{t('ai.degradedHelp')}</p>
          ) : null}

          {guidance.microSteps.length > 0 ? (
            <ol className="space-y-2">
              {guidance.microSteps.map((microStep) => (
                <li key={microStep.subStep} className="rounded-lg bg-white p-3 text-sm shadow-sm">
                  <p>{microStep.guidance}</p>
                  {microStep.example ? (
                    <p className="mt-1 text-xs text-slate-500">
                      <span className="font-medium">{t('ai.example')} : </span>
                      {microStep.example}
                    </p>
                  ) : null}
                  {microStep.commonMistake ? (
                    <p className="mt-1 text-xs text-amber-700">
                      <span className="font-medium">{t('ai.commonMistake')} : </span>
                      {microStep.commonMistake}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}

          {guidance.guidance.ruleViolations.length > 0 ? (
            <div className="rounded-lg bg-white p-3 text-xs text-slate-600">
              <p className="mb-1 font-semibold">{t('ai.ruleViolations')}</p>
              <ul className="space-y-1">
                {guidance.guidance.ruleViolations.map((violation) => (
                  <li key={violation.rule}>
                    <span className="font-medium">{violation.rule}</span> — {violation.detail}{' '}
                    <span className="text-slate-500">{violation.remediation}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {guidance.guidance.status === 'draft' && isSupervisorRole(role) ? (
            <button
              type="button"
              className="btn-primary !min-h-0 !py-1.5"
              onClick={onValidate}
              disabled={isValidating}
            >
              {t('ai.validateDraft')}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
