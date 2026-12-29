import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useI18n } from './i18n';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'bokhyllan_theme';

function getStoredPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage errors
  }
  return 'system';
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  cycleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(getStoredPreference);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme);

  const resolved: ResolvedTheme = preference === 'system' ? systemTheme : preference;

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const cycleTheme = useCallback(() => {
    setPreference(
      preference === 'system'
        ? systemTheme === 'dark'
          ? 'light'
          : 'dark'
        : preference === 'dark'
          ? 'light'
          : 'system'
    );
  }, [preference, systemTheme, setPreference]);

  // React live to OS/browser theme changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  // Sync <html class="dark"> and <meta name="theme-color">
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'dark' ? '#131816' : '#FAF8F5');
    }
  }, [resolved]);

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference, cycleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}

export function ThemeToggleButton() {
  const { preference, resolved, cycleTheme } = useTheme();
  const { t } = useI18n();

  const label =
    preference === 'system'
      ? t(
          `Tema: System (${resolved === 'dark' ? 'mörkt' : 'ljust'}) — klicka för att byta`,
          `Theme: System (${resolved}) — click to switch`
        )
      : preference === 'dark'
        ? t('Tema: Nattläge — klicka för att byta', 'Theme: Dark mode — click to switch')
        : t('Tema: Ljust — klicka för att byta', 'Theme: Light mode — click to switch');

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={label}
      aria-label={label}
      className="p-2 rounded-lg border border-transparent hover:border-[var(--border-stone)] hover:bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition cursor-pointer"
    >
      {preference === 'system' ? (
        <Monitor className="h-4 w-4" />
      ) : resolved === 'dark' ? (
        <Moon className="h-4 w-4 text-amber-300" />
      ) : (
        <Sun className="h-4 w-4 text-amber-600" />
      )}
    </button>
  );
}

export function ThemeSelector() {
  const { preference, setPreference } = useTheme();
  const { t } = useI18n();

  const options: Array<{ value: ThemePreference; label: string; icon: ReactNode }> = [
    { value: 'system', label: t('System', 'System'), icon: <Monitor className="h-3.5 w-3.5" /> },
    { value: 'light', label: t('Ljust', 'Light'), icon: <Sun className="h-3.5 w-3.5" /> },
    { value: 'dark', label: t('Mörkt', 'Dark'), icon: <Moon className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className="inline-flex rounded-lg bg-[var(--bg-muted)] p-0.5 border border-[var(--border-stone)]"
      role="group"
      aria-label={t('Färgtema', 'Color theme')}
    >
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => setPreference(opt.value)}
          aria-pressed={preference === opt.value}
          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
            preference === opt.value
              ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
}
