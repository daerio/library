import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { BookSort } from './types';

export type Language = 'sv' | 'en';

const STORAGE_KEY = 'bokhyllan_lang';

export function getStoredLanguage(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'sv' || saved === 'en') return saved;
  } catch {
    // Ignore storage errors
  }
  const browserLang = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase();
  return browserLang.startsWith('sv') ? 'sv' : 'en';
}

const GENRE_MAP: Record<string, { sv: string; en: string }> = {
  'sci-fi': { sv: 'Sci-Fi', en: 'Sci-Fi' },
  fantasy: { sv: 'Fantasy', en: 'Fantasy' },
  äventyr: { sv: 'Äventyr', en: 'Adventure' },
  adventure: { sv: 'Äventyr', en: 'Adventure' },
  'deckare & thriller': { sv: 'Deckare & Thriller', en: 'Crime & Thriller' },
  'crime & thriller': { sv: 'Deckare & Thriller', en: 'Crime & Thriller' },
  skönlitteratur: { sv: 'Skönlitteratur', en: 'Fiction' },
  fiction: { sv: 'Skönlitteratur', en: 'Fiction' },
  klassiker: { sv: 'Klassiker', en: 'Classics' },
  classics: { sv: 'Klassiker', en: 'Classics' },
  barnbok: { sv: 'Barnbok', en: "Children's" },
  "children's": { sv: 'Barnbok', en: "Children's" },
  ungdom: { sv: 'Ungdom', en: 'Young Adult' },
  'young adult': { sv: 'Ungdom', en: 'Young Adult' },
  historisk: { sv: 'Historisk', en: 'Historical' },
  historical: { sv: 'Historisk', en: 'Historical' },
  biografi: { sv: 'Biografi', en: 'Biography' },
  biography: { sv: 'Biografi', en: 'Biography' },
  facklitteratur: { sv: 'Facklitteratur', en: 'Non-Fiction' },
  'non-fiction': { sv: 'Facklitteratur', en: 'Non-Fiction' },
  skräck: { sv: 'Skräck', en: 'Horror' },
  horror: { sv: 'Skräck', en: 'Horror' },
  romantik: { sv: 'Romantik', en: 'Romance' },
  romance: { sv: 'Romantik', en: 'Romance' },
  poesi: { sv: 'Poesi', en: 'Poetry' },
  poetry: { sv: 'Poesi', en: 'Poetry' },
  seriealbum: { sv: 'Seriealbum', en: 'Comics & Graphic' },
  'comics & graphic': { sv: 'Seriealbum', en: 'Comics & Graphic' },
  övrigt: { sv: 'Övrigt', en: 'Other' },
  other: { sv: 'Övrigt', en: 'Other' },
};

const FORMAT_MAP: Record<string, { sv: string; en: string }> = {
  inbunden: { sv: 'Inbunden', en: 'Hardcover' },
  hardcover: { sv: 'Inbunden', en: 'Hardcover' },
  pocket: { sv: 'Pocket', en: 'Paperback (Pocket)' },
  'paperback (pocket)': { sv: 'Pocket', en: 'Paperback (Pocket)' },
  storpocket: { sv: 'Storpocket', en: 'Trade Paperback' },
  'trade paperback': { sv: 'Storpocket', en: 'Trade Paperback' },
  häftad: { sv: 'Häftad', en: 'Softcover' },
  softcover: { sv: 'Häftad', en: 'Softcover' },
  paperback: { sv: 'Häftad', en: 'Paperback' },
  'danskt band': { sv: 'Danskt band', en: 'Flexibound' },
  flexibound: { sv: 'Danskt band', en: 'Flexibound' },
  kartonnage: { sv: 'Kartonnage', en: 'Board / Hardboard' },
  'board / hardboard': { sv: 'Kartonnage', en: 'Board / Hardboard' },
  'e-bok': { sv: 'E-bok', en: 'E-book' },
  'e-book': { sv: 'E-bok', en: 'E-book' },
  ljudbok: { sv: 'Ljudbok', en: 'Audiobook' },
  audiobook: { sv: 'Ljudbok', en: 'Audiobook' },
};

const LANGUAGE_MAP: Record<string, { sv: string; en: string }> = {
  svenska: { sv: 'Svenska', en: 'Swedish' },
  swedish: { sv: 'Svenska', en: 'Swedish' },
  engelska: { sv: 'Engelska', en: 'English' },
  english: { sv: 'Engelska', en: 'English' },
  norska: { sv: 'Norska', en: 'Norwegian' },
  norwegian: { sv: 'Norska', en: 'Norwegian' },
  danska: { sv: 'Danska', en: 'Danish' },
  danish: { sv: 'Danska', en: 'Danish' },
  finska: { sv: 'Finska', en: 'Finnish' },
  finnish: { sv: 'Finska', en: 'Finnish' },
  tyska: { sv: 'Tyska', en: 'German' },
  german: { sv: 'Tyska', en: 'German' },
  franska: { sv: 'Franska', en: 'French' },
  french: { sv: 'Franska', en: 'French' },
  spanska: { sv: 'Spanska', en: 'Spanish' },
  spanish: { sv: 'Spanska', en: 'Spanish' },
  italienska: { sv: 'Italienska', en: 'Italian' },
  italian: { sv: 'Italienska', en: 'Italian' },
};

interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: (sv: string, en: string) => string;
  sortLabel: (sort: BookSort) => string;
  displayGenre: (value: string) => string;
  displayFormat: (value: string) => string;
  displayLanguage: (value: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(getStoredLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'en' ? 'Bookshelf' : 'Bokhyllan';
  }, [lang]);

  const t = useCallback((sv: string, en: string) => (lang === 'en' ? en : sv), [lang]);

  const sortLabel = useCallback(
    (sort: BookSort) => {
      switch (sort) {
        case 'created_desc':
          return lang === 'en' ? 'Newest' : 'Senast tillagd';
        case 'created_asc':
          return lang === 'en' ? 'Oldest' : 'Äldst tillagd';
        case 'title_asc':
          return lang === 'en' ? 'Title A–Z' : 'Titel A–Ö';
        case 'title_desc':
          return lang === 'en' ? 'Title Z–A' : 'Titel Ö–A';
        case 'author_asc':
          return lang === 'en' ? 'Author A–Z' : 'Författare A–Ö';
        case 'author_desc':
          return lang === 'en' ? 'Author Z–A' : 'Författare Ö–A';
        case 'year_desc':
          return lang === 'en' ? 'Year (newest)' : 'År (nyast)';
        case 'year_asc':
          return lang === 'en' ? 'Year (oldest)' : 'År (äldst)';
      }
    },
    [lang]
  );

  const displayGenre = useCallback(
    (value: string) => GENRE_MAP[value.trim().toLowerCase()]?.[lang] ?? value,
    [lang]
  );

  const displayFormat = useCallback(
    (value: string) => FORMAT_MAP[value.trim().toLowerCase()]?.[lang] ?? value,
    [lang]
  );

  const displayLanguage = useCallback(
    (value: string) => LANGUAGE_MAP[value.trim().toLowerCase()]?.[lang] ?? value,
    [lang]
  );

  return (
    <I18nContext.Provider
      value={{ lang, setLang, t, sortLabel, displayGenre, displayFormat, displayLanguage }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside LanguageProvider');
  }
  return ctx;
}

export function LanguageToggle({ variant = 'light' }: { variant?: 'light' | 'muted' }) {
  const { lang, setLang, t } = useI18n();
  const baseBg =
    variant === 'muted'
      ? 'bg-[var(--bg-muted)] border border-[var(--border-stone)]'
      : 'bg-[var(--bg-surface)] border border-[var(--border-stone)]';

  return (
    <div
      className={`inline-flex items-center rounded-md p-0.5 text-[11px] font-medium ${baseBg}`}
      role="group"
      aria-label={t('Språk', 'Language')}
    >
      <button
        type="button"
        onClick={() => setLang('sv')}
        className={`px-1.5 py-0.5 rounded transition cursor-pointer ${
          lang === 'sv'
            ? 'bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
        }`}
        aria-pressed={lang === 'sv'}
      >
        SV
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`px-1.5 py-0.5 rounded transition cursor-pointer ${
          lang === 'en'
            ? 'bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
        }`}
        aria-pressed={lang === 'en'}
      >
        EN
      </button>
    </div>
  );
}
