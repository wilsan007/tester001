import { useI18n } from '../i18n/I18nProvider.js';
import { useQualityDashboard } from '../api/hooks.js';
import { isSupervisorRole, useSession } from '../store/session.js';
import type { MessageKey } from '../i18n/messages.js';

function Metric({ labelKey, value }: { labelKey: MessageKey; value: number }) {
  const { t, formatNumber } = useI18n();
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <p className="text-xl font-semibold">{formatNumber(value)}</p>
      <p className="text-xs text-slate-600">{t(labelKey)}</p>
    </div>
  );
}

export function QualityPage(): JSX.Element {
  const { t } = useI18n();
  const role = useSession((state) => state.user?.role);
  const { data, isLoading } = useQualityDashboard(isSupervisorRole(role));

  if (isLoading || !data) return <p className="text-sm text-slate-500">{t('common.loading')}</p>;

  return (
    <section className="space-y-4">
      <h1 className="text-lg font-semibold">{t('quality.title')}</h1>

      <div className="card space-y-3">
        <h2 className="text-sm font-semibold">{t('quality.nonConformities')}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric labelKey="quality.open" value={data.nonConformities.open} />
          <Metric labelKey="quality.critical" value={data.nonConformities.critical} />
          <Metric labelKey="quality.autoDetected" value={data.nonConformities.autoDetected} />
          <Metric labelKey="quality.integrityAlerts" value={data.integrityAlerts} />
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="text-sm font-semibold">{t('quality.capas')}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Metric labelKey="quality.awaitingEffectiveness" value={data.capas.awaitingEffectiveness} />
          <Metric labelKey="quality.reopened" value={data.capas.reopened} />
          <Metric labelKey="quality.closed" value={data.capas.closed} />
        </div>
      </div>
    </section>
  );
}
