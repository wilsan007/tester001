import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider.js';
import { useEmployeeDashboard } from '../api/hooks.js';
import { StatusBadge } from '../components/StatusBadge.js';
import type { MessageKey } from '../i18n/messages.js';

function Tile({ labelKey, value, tone }: { labelKey: MessageKey; value: number; tone: string }) {
  const { t, formatNumber } = useI18n();
  return (
    <div className={`rounded-xl p-4 ${tone}`}>
      <p className="text-2xl font-semibold">{formatNumber(value)}</p>
      <p className="text-xs font-medium">{t(labelKey)}</p>
    </div>
  );
}

export function DashboardPage(): JSX.Element {
  const { t, formatDate } = useI18n();
  const { data, isLoading } = useEmployeeDashboard();

  if (isLoading || !data) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;

  return (
    <section className="space-y-4">
      <h1 className="text-lg font-semibold">{t('dashboard.title')}</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Tile labelKey="dashboard.assigned" value={data.assigned} tone="bg-white text-slate-800" />
        <Tile labelKey="dashboard.inProgress" value={data.inProgress} tone="bg-blue-50 text-blue-900" />
        <Tile labelKey="dashboard.blocked" value={data.blocked} tone="bg-red-50 text-red-900" />
        <Tile labelKey="dashboard.submitted" value={data.submitted} tone="bg-amber-50 text-amber-900" />
        <Tile labelKey="dashboard.overdue" value={data.overdue} tone="bg-rose-50 text-rose-900" />
      </div>

      <div className="card">
        <h2 className="mb-3 text-sm font-semibold">{t('dashboard.nextDue')}</h2>
        <ul className="divide-y divide-slate-100">
          {data.nextDue.map((action) => (
            <li key={action.id} className="flex flex-wrap items-center gap-2 py-2">
              <Link to={`/actions/${action.id}`} className="mr-auto text-sm font-medium text-brand-700">
                {action.title}
              </Link>
              <span className="text-xs text-slate-500">{formatDate(action.dueAt)}</span>
              <StatusBadge status={action.status} />
            </li>
          ))}
          {data.nextDue.length === 0 ? (
            <li className="py-2 text-sm text-slate-500">{t('actions.empty')}</li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}
