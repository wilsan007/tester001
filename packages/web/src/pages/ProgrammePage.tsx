import { useI18n } from '../i18n/I18nProvider.js';
import { useProgramme } from '../api/hooks.js';
import type { MessageKey } from '../i18n/messages.js';

const PHASE_STYLES: Record<string, string> = {
  done: 'bg-emerald-100 text-emerald-800',
  in_progress: 'bg-blue-100 text-blue-800',
  planned: 'bg-slate-100 text-slate-600',
};

/**
 * Programme de certification.
 *
 * Un projet de première certification se juge sur trois questions : où en
 * sommes-nous, ce qui a été livré, et ce que cela coûte. La page répond aux
 * trois sans obliger la direction à ouvrir un tableur.
 */
export function ProgrammePage(): JSX.Element {
  const { t, formatDate, formatNumber, locale } = useI18n();
  const { data, isLoading, isError } = useProgramme();

  if (isLoading) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;
  if (isError || !data) return <p className="card text-sm text-slate-500">{t('programme.none')}</p>;

  const { programme, progress, cost, schedule } = data;
  const money = (value: number) =>
    new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
      style: 'currency',
      currency: programme.budget.currency,
      maximumFractionDigits: 0,
    }).format(value);

  return (
    <section className="space-y-4">
      <div className="card space-y-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="mr-auto text-lg font-semibold">{t('programme.title')}</h1>
          <span className="badge bg-brand-50 text-brand-700">
            {progress.completedPhases}/{progress.totalPhases} ·{' '}
            {formatNumber(progress.ratio, { style: 'percent' })}
          </span>
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            {t('programme.driver')}
          </p>
          <p className="mt-1 text-sm text-slate-700">{programme.driver}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-xs text-slate-500">{t('programme.kickoff')}</p>
            <p className="text-sm font-medium">{formatDate(programme.kickoffDate)}</p>
            <p className="text-xs text-slate-500">
              {t('programme.elapsed', { days: schedule.elapsedDays })}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-xs text-slate-500">{t('programme.target')}</p>
            <p className="text-sm font-medium">
              {formatDate(programme.targetCertificationDate)}
            </p>
            <p className="text-xs text-slate-500">
              {t('programme.remaining', { days: schedule.remainingDays })}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-xs text-slate-500">{t('programme.scope')}</p>
            <p className="text-sm font-medium">
              {t('programme.sites', {
                sites: programme.siteCount,
                sampled: programme.sampledSiteCount,
              })}
            </p>
            <p className="text-xs text-slate-500">
              {t('programme.headcount', { count: programme.employeeCount })} ·{' '}
              {t('programme.months', { count: schedule.durationMonths })}
            </p>
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="mb-3 text-sm font-semibold">{t('programme.phases')}</h2>
        <ol className="space-y-2">
          {programme.phases.map((phase) => (
            <li key={phase.key} className="rounded-lg border border-slate-100 p-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="mr-auto text-sm font-medium">
                  {t(`phase.${phase.key}` as MessageKey)}
                </span>
                <span className="text-xs text-slate-500">
                  {formatDate(phase.plannedStart)} → {formatDate(phase.plannedEnd)}
                </span>
                <span className={`badge ${PHASE_STYLES[phase.status]}`}>
                  {t(`programme.status.${phase.status}` as MessageKey)}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{phase.objective}</p>
              <p className="mt-1 text-xs text-slate-500">
                {t('programme.effortDays', { count: phase.internalEffortDays })}
                {phase.consultingDays > 0
                  ? ` · ${t('programme.consulting')} ${t('programme.days', { count: phase.consultingDays })}`
                  : ''}
              </p>
              {phase.deliverables.length > 0 ? (
                <p className="mt-1 text-xs text-slate-500">
                  <span className="font-medium">{t('programme.deliverables')} : </span>
                  {phase.deliverables.join(' · ')}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </div>

      <div className="card">
        <h2 className="mb-3 text-sm font-semibold">{t('programme.milestones')}</h2>
        <ul className="divide-y divide-slate-100">
          {programme.milestones.map((milestone) => (
            <li key={milestone.key} className="flex flex-wrap items-center gap-2 py-2">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] ${
                  milestone.achieved
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-400'
                }`}
                aria-hidden
              >
                {milestone.achieved ? '✓' : '·'}
              </span>
              <span className="mr-auto text-sm">{milestone.label}</span>
              {milestone.detail ? (
                <span className="text-xs text-slate-500">{milestone.detail}</span>
              ) : null}
              <span className="w-28 text-right text-xs text-slate-500">
                {formatDate(milestone.date)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2 className="mb-3 text-sm font-semibold">{t('programme.budget')}</h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">{t('programme.consulting')}</dt>
            <dd className="text-sm font-medium">
              {t('programme.days', { count: programme.budget.consultingDays })} ×{' '}
              {money(programme.budget.consultingDayRate)}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">{t('programme.certification')}</dt>
            <dd className="text-sm font-medium">
              {t('programme.days', { count: programme.budget.certificationAuditDays })} ×{' '}
              {money(programme.budget.certificationDayRate)}
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <dt className="text-xs text-slate-500">{t('programme.internalEffort')}</dt>
            <dd className="text-sm font-medium">
              {t('programme.effortDays', { count: programme.budget.internalEffortDays })}
            </dd>
          </div>
          <div className="rounded-lg bg-brand-50 px-3 py-2">
            <dt className="text-xs text-brand-700">{t('programme.externalCost')}</dt>
            <dd className="text-sm font-semibold text-brand-800">{money(cost.external)}</dd>
            <dd className="text-xs text-brand-700">
              {t('programme.totalCost')} : {money(cost.total)}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
