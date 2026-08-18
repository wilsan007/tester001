import { useI18n } from '../i18n/I18nProvider.js';
import { useAuditReadiness } from '../api/hooks.js';
import { isSupervisorRole, useSession } from '../store/session.js';
import type { AuditReadinessRow } from '../api/types.js';
import type { MessageKey } from '../i18n/messages.js';

const STATUS_STYLES: Record<AuditReadinessRow['status'], string> = {
  ready: 'bg-emerald-100 text-emerald-800',
  in_progress: 'bg-blue-100 text-blue-800',
  not_started: 'bg-slate-100 text-slate-700',
  no_workflow: 'bg-amber-100 text-amber-800',
};

export function AuditReadinessPage(): JSX.Element {
  const { t, formatNumber } = useI18n();
  const role = useSession((state) => state.user?.role);
  const { data, isLoading } = useAuditReadiness(isSupervisorRole(role));

  if (isLoading || !data) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="mr-auto text-lg font-semibold">{t('audit.title')}</h1>
        <p className="text-sm text-slate-600">
          {t('audit.readiness')} :{' '}
          <span className="font-semibold">
            {formatNumber(data.readinessRatio, { style: 'percent' })}
          </span>
        </p>
      </div>

      <p className="text-sm text-slate-600">
        {t('audit.clausesCovered', {
          covered: data.rows.filter((row) => row.workflowId !== null).length,
          total: data.rows.length,
        })}
      </p>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[46rem] text-left text-sm">
          <thead className="text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-3">{t('actions.clause')}</th>
              <th className="py-2 pr-3">{t('audit.requirement')}</th>
              <th className="py-2 pr-3">{t('audit.evidenceType')}</th>
              <th className="py-2 pr-3">{t('audit.frequency')}</th>
              <th className="py-2 pr-3">{t('audit.responsible')}</th>
              <th className="py-2 pr-3">{t('audit.evidenceCount')}</th>
              <th className="py-2 pr-3">{t('audit.workflow')}</th>
              <th className="py-2">{t('audit.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.rows.map((row) => (
              <tr key={row.clause}>
                <td className="py-2 pr-3 font-medium">{row.clause}</td>
                <td className="py-2 pr-3">
                  {row.operationalRequirement}
                  <span
                    className="ml-2 text-[11px] text-slate-400"
                    title={t(`audit.source.${row.source}` as MessageKey)}
                  >
                    {t(`audit.source.${row.source}` as MessageKey)}
                  </span>
                </td>
                <td className="py-2 pr-3 text-slate-600">{row.evidenceType}</td>
                <td className="py-2 pr-3 text-slate-600">{row.frequency}</td>
                <td className="py-2 pr-3 text-slate-600">{row.responsibleRole}</td>
                <td className="py-2 pr-3 text-slate-600">{row.evidenceCount}</td>
                <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">
                  {row.workflowId ?? '—'}
                </td>
                <td className="py-2">
                  <span className={`badge ${STATUS_STYLES[row.status]}`}>
                    {t(`audit.state.${row.status}` as MessageKey)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
