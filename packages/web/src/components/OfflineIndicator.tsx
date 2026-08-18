import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.js';
import { countQueued } from '../offline/queue.js';

/**
 * Indicateur de synchronisation hors ligne.
 * Rend visible ce que la PWA détient encore localement (§7.1).
 */
export function OfflineIndicator(): JSX.Element | null {
  const { t } = useI18n();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);

    let cancelled = false;
    const refresh = () => {
      void countQueued().then((count) => {
        if (!cancelled) setPending(count);
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 5_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (online && pending === 0) return null;

  return (
    <div className="flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
      <span className="inline-block h-2 w-2 rounded-full bg-amber-500" aria-hidden />
      {online ? t('offline.pending', { count: pending }) : t('offline.offline')}
    </div>
  );
}
