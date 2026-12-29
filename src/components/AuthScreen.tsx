import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { authApi } from '../api';
import { LanguageToggle, useI18n } from '../i18n';
import { ThemeToggleButton } from '../theme';
import type { User } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [requiresInviteCode, setRequiresInviteCode] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [libraryName, setLibraryName] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    authApi
      .getConfig()
      .then((cfg) => setRequiresInviteCode(cfg.requiresInviteCode))
      .catch(() => {
        // Ignore config error
      });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const { user } = await authApi.login({ username, password });
        onAuthenticated(user);
      } else {
        const { user } = await authApi.register({
          username,
          password,
          displayName,
          libraryName: libraryName.trim() || undefined,
          inviteCode: inviteCode.trim() || undefined,
        });
        onAuthenticated(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Något gick fel.', 'Something went wrong.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6 animate-fade-in">
        <div className="flex items-center justify-between">
          <h1 className="font-serif-display text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            {t('Bokhyllan', 'Bookshelf')}
          </h1>
          <div className="flex items-center gap-1.5">
            <ThemeToggleButton />
            <LanguageToggle variant="muted" />
          </div>
        </div>

        <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-stone)] p-6 space-y-5">
          <div className="flex gap-4 border-b border-[var(--border-stone)] text-sm">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`pb-2.5 -mb-px font-medium transition cursor-pointer border-b-2 ${
                mode === 'login'
                  ? 'border-[var(--ink-primary)] text-[var(--ink-primary)]'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {t('Logga in', 'Log in')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`pb-2.5 -mb-px font-medium transition cursor-pointer border-b-2 ${
                mode === 'register'
                  ? 'border-[var(--ink-primary)] text-[var(--ink-primary)]'
                  : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {t('Skapa bibliotek', 'Create library')}
            </button>
          </div>

          {error && (
            <div className="rounded-lg border border-[var(--danger-soft-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-ink)]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={t('Ditt namn', 'Your name')}
                  className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none"
                />
                <input
                  type="text"
                  value={libraryName}
                  onChange={(e) => setLibraryName(e.target.value)}
                  placeholder={t('Bibliotekets namn (valfritt)', 'Library name (optional)')}
                  className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </>
            )}

            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t('Användarnamn', 'Username')}
              className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none"
            />

            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === 'register'
                  ? t('Lösenord (minst 8 tecken)', 'Password (min 8 chars)')
                  : t('Lösenord', 'Password')
              }
              className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none"
            />

            {mode === 'register' && requiresInviteCode && (
              <input
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder={t('Inbjudningskod', 'Invite code')}
                className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[var(--ink-primary)] hover:opacity-90 disabled:opacity-50 text-[var(--bg-canvas)] font-medium py-2.5 text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login' ? t('Logga in', 'Log in') : t('Skapa konto', 'Create account')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
