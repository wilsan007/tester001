import { useI18n } from '../i18n/I18nProvider.js';
import { useWorkflows } from '../api/hooks.js';

export function WorkflowsPage(): JSX.Element {
  const { t } = useI18n();
  const { data, isLoading } = useWorkflows();

  if (isLoading || !data) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;

  return (
    <section className="space-y-4">
      <h1 className="text-lg font-semibold">{t('workflows.title')}</h1>

      <ul className="grid gap-3 sm:grid-cols-2">
        {data.workflows.map((workflow) => (
          <li key={workflow.id} className="card">
            <p className="font-medium">{workflow.name}</p>
            <p className="text-xs text-slate-500">
              {t('actions.clause')} {workflow.clause} · {t('workflows.version')} {workflow.version}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {workflow.actionCount} × action · {workflow.stepCount} {t('workflows.steps').toLowerCase()}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-400">{workflow.id}</p>
          </li>
        ))}
      </ul>

      <div className="card">
        <h2 className="mb-3 text-sm font-semibold">{t('workflows.coverage')}</h2>
        <ul className="divide-y divide-slate-100">
          {data.clauseCoverage.map((entry) => (
            <li key={entry.clause} className="flex flex-wrap items-center gap-2 py-2">
              <span className="w-12 text-sm font-medium">{entry.clause}</span>
              <span className="mr-auto text-sm text-slate-700">{entry.title}</span>
              <span
                className={`badge ${
                  entry.implemented ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {entry.implemented ? t('workflows.implemented') : t('workflows.planned')}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
