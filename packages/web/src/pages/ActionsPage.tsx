import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider.js';
import { useAssignedActions } from '../api/hooks.js';
import { StatusBadge } from '../components/StatusBadge.js';

export function ActionsPage(): JSX.Element {
  const { t, formatDate } = useI18n();
  const { data, isLoading, isError, refetch } = useAssignedActions();

  if (isLoading) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;
  if (isError) {
    return (
      <div className="card space-y-2">
        <p className="text-sm text-red-700">{t('common.error')}</p>
        <button type="button" className="btn-secondary" onClick={() => void refetch()}>
          {t('common.retry')}
        </button>
      </div>
    );
  }

  const actions = data?.actions ?? [];
  const now = Date.now();

  return (
    <section className="space-y-3">
      <h1 className="text-lg font-semibold">{t('actions.title')}</h1>

      {actions.length === 0 ? (
        <p className="card text-sm text-slate-500">{t('actions.empty')}</p>
      ) : (
        <ul className="space-y-3">
          {actions.map((action) => {
            const overdue =
              action.dueAt !== null &&
              new Date(action.dueAt).getTime() < now &&
              !['approved', 'submitted'].includes(action.status);

            return (
              <li key={action.id} className="card">
                <div className="flex flex-wrap items-start gap-2">
                  <div className="mr-auto">
                    <p className="font-medium">{action.title}</p>
                    <p className="text-xs text-slate-500">
                      {t('actions.clause')} {action.clause} · {action.workflowId}
                    </p>
                  </div>
                  <StatusBadge status={action.status} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  <span className={overdue ? 'font-medium text-red-700' : 'text-slate-600'}>
                    {t('actions.due')} : {formatDate(action.dueAt)}
                    {overdue ? ` · ${t('actions.overdue')}` : ''}
                  </span>
                  <Link to={`/actions/${action.id}`} className="btn-primary ml-auto !min-h-0 !py-1.5">
                    {t('actions.open')}
                  </Link>
                </div>

                {action.blockedReason ? (
                  <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                    {action.blockedReason}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
