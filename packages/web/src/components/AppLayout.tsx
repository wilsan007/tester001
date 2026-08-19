import { NavLink, Outlet } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider.js';
import { isSupervisorRole, useSession } from '../store/session.js';
import { useOfflineSync } from '../offline/useOfflineSync.js';
import { LanguageSwitcher } from './LanguageSwitcher.js';
import { OfflineIndicator } from './OfflineIndicator.js';
import type { MessageKey } from '../i18n/messages.js';

interface NavItem {
  to: string;
  key: MessageKey;
  supervisorOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/actions', key: 'nav.actions' },
  { to: '/dashboard', key: 'nav.dashboard' },
  { to: '/quality', key: 'nav.quality', supervisorOnly: true },
  { to: '/audit-readiness', key: 'nav.auditReadiness', supervisorOnly: true },
  { to: '/programme', key: 'nav.programme', supervisorOnly: true },
  { to: '/workflows', key: 'nav.workflows' },
];

export function AppLayout(): JSX.Element {
  const { t } = useI18n();
  const user = useSession((state) => state.user);
  const signOut = useSession((state) => state.signOut);
  const supervisor = isSupervisorRole(user?.role);

  // Rejoue les soumissions capturées hors ligne dès le retour du réseau.
  useOfflineSync();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="mr-auto">
            <p className="text-sm font-semibold leading-tight">{t('appName')}</p>
            <p className="text-xs text-slate-500">{t('appSubtitle')}</p>
          </div>
          <OfflineIndicator />
          <LanguageSwitcher />
          {user ? (
            <button type="button" className="btn-secondary !min-h-0 !py-1 text-xs" onClick={signOut}>
              {t('nav.signOut')}
            </button>
          ) : null}
        </div>

        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2">
          {NAV_ITEMS.filter((item) => !item.supervisorOnly || supervisor).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'
                }`
              }
            >
              {t(item.key)}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        <Outlet />
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-slate-400">
        {user ? `${user.fullName} · ${user.role}` : null}
      </footer>
    </div>
  );
}
