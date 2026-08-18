import { useI18n } from '../i18n/I18nProvider.js';
import type { ActionStatus } from '../api/types.js';
import type { MessageKey } from '../i18n/messages.js';

const STYLES: Record<ActionStatus, string> = {
  assigned: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-blue-100 text-blue-800',
  blocked: 'bg-red-100 text-red-800',
  submitted: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-rose-100 text-rose-800',
};

export function StatusBadge({ status }: { status: ActionStatus }): JSX.Element {
  const { t } = useI18n();
  return <span className={`badge ${STYLES[status]}`}>{t(`status.${status}` as MessageKey)}</span>;
}
