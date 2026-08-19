import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n/I18nProvider.js';
import { useLogin } from '../api/hooks.js';
import { ApiError } from '../api/client.js';
import { LanguageSwitcher } from '../components/LanguageSwitcher.js';

/**
 * Comptes du jeu de démonstration.
 *
 * Deux organisations engagées dans une première certification, plus le jeu
 * technique minimal utilisé par les tests.
 */
const DEMO_ACCOUNTS = [
  { email: 'helene@verdier-industries.fr', role: 'quality_manager · Verdier, 3 sites' },
  { email: 'thierry@verdier-industries.fr', role: 'site_manager · Verdier' },
  { email: 'olivier@verdier-industries.fr', role: 'operator · Saint-Étienne' },
  { email: 'yannick@verdier-industries.fr', role: 'operator · Roanne' },
  { email: 'camille@novaplast-ouest.fr', role: 'quality_manager · Novaplast, 1 site' },
  { email: 'malik@novaplast-ouest.fr', role: 'operator · Nantes' },
  { email: 'marie@demo.test', role: 'operator · jeu technique' },
];

export function LoginPage(): JSX.Element {
  const { t } = useI18n();
  const navigate = useNavigate();
  const login = useLogin();
  const [email, setEmail] = useState('helene@verdier-industries.fr');
  const [password, setPassword] = useState('demo');

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    login.mutate({ email, password }, { onSuccess: () => navigate('/actions') });
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-10">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">{t('appName')}</h1>
          <p className="text-sm text-slate-500">{t('appSubtitle')}</p>
        </div>
        <LanguageSwitcher />
      </div>

      <form className="card space-y-4" onSubmit={submit}>
        <div>
          <h2 className="text-lg font-semibold">{t('login.title')}</h2>
          <p className="text-sm text-slate-500">{t('login.intro')}</p>
        </div>

        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('login.email')}</span>
          <input
            className="field"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium">{t('login.password')}</span>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        {login.error ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {login.error instanceof ApiError ? login.error.payload.message : t('common.error')}
          </p>
        ) : null}

        <button type="submit" className="btn-primary w-full" disabled={login.isPending}>
          {login.isPending ? t('common.loading') : t('login.submit')}
        </button>

        <p className="text-xs text-slate-500">{t('login.demoHint')}</p>
      </form>

      <div className="card">
        <h3 className="mb-2 text-sm font-semibold">{t('login.demoAccounts')}</h3>
        <ul className="space-y-1 text-sm">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                className="text-brand-600 hover:underline"
                onClick={() => setEmail(account.email)}
              >
                {account.email}
              </button>
              <span className="ml-2 text-xs text-slate-500">{account.role}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
