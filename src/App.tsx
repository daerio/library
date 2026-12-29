import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, ScanBarcode, Settings, LogOut, Loader2, CheckCircle2 } from 'lucide-react';
import { authApi, booksApi } from './api';
import { AuthScreen } from './components/AuthScreen';
import { LibraryGallery } from './components/LibraryGallery';
import { BookDetailModal } from './components/BookDetailModal';
import { BookFormModal, type BookFormPreset } from './components/BookFormModal';
import { IsbnScannerModal } from './components/IsbnScannerModal';
import { SettingsModal } from './components/SettingsModal';
import { LanguageToggle, useI18n } from './i18n';
import { ThemeToggleButton } from './theme';
import type {
  Book,
  BookFilters,
  LibraryFacets,
  LibraryStats,
  LookupEdition,
  User,
} from './types';

const DEFAULT_FILTERS: BookFilters = {
  q: '',
  genre: '',
  format: '',
  language: '',
  publisher: '',
  yearFrom: '',
  yearTo: '',
  onlyMultiEdition: false,
  sort: 'created_desc',
};

const EMPTY_STATS: LibraryStats = {
  totalBooks: 0,
  uniqueWorks: 0,
  multiEditionWorks: 0,
};

const EMPTY_FACETS: LibraryFacets = {
  genres: [],
  formats: [],
  languages: [],
  conditions: [],
  shelves: [],
  tags: [],
  publishers: [],
};

export default function App() {
  const { t } = useI18n();
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [books, setBooks] = useState<Book[]>([]);
  const [stats, setStats] = useState<LibraryStats>(EMPTY_STATS);
  const [facets, setFacets] = useState<LibraryFacets>(EMPTY_FACETS);
  const [filters, setFilters] = useState<BookFilters>(DEFAULT_FILTERS);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loadingBooks, setLoadingBooks] = useState(false);

  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [formPreset, setFormPreset] = useState<BookFormPreset | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    authApi
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecking(false));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(filters.q), 180);
    return () => window.clearTimeout(timer);
  }, [filters.q]);

  const fetchBooks = useCallback(async () => {
    if (!user) return;
    setLoadingBooks(true);
    try {
      const res = await booksApi.list({
        ...filters,
        q: debouncedQuery,
      });
      setBooks(res.books);
      setStats(res.stats);
      setFacets(res.facets);
    } catch (err) {
      console.error('Failed to fetch books:', err);
    } finally {
      setLoadingBooks(false);
    }
  }, [
    user,
    debouncedQuery,
    filters.genre,
    filters.format,
    filters.language,
    filters.publisher,
    filters.yearFrom,
    filters.yearTo,
    filters.onlyMultiEdition,
    filters.sort,
  ]);

  useEffect(() => {
    fetchBooks();
  }, [fetchBooks]);

  async function handleLogout() {
    try {
      await authApi.logout();
    } catch {
      // Ignore
    }
    setUser(null);
    setBooks([]);
    setStats(EMPTY_STATS);
    setFacets(EMPTY_FACETS);
    setFilters(DEFAULT_FILTERS);
    setSelectedBook(null);
    setFormPreset(null);
    setScannerOpen(false);
    setSettingsOpen(false);
  }

  function handleBookSaved(book: Book, isNew: boolean) {
    setFormPreset(null);
    if (!isNew) setSelectedBook(book);
    fetchBooks();
    showToast(
      isNew
        ? t(`”${book.title}” tillagd.`, `“${book.title}” added.`)
        : t(`”${book.title}” uppdaterad.`, `“${book.title}” updated.`)
    );
  }

  function handleBookDeleted() {
    setSelectedBook(null);
    fetchBooks();
    showToast(t('Boken togs bort.', 'Book deleted.'));
  }

  function handleOpenEditionsFromScanner(edition: LookupEdition) {
    setScannerOpen(false);
    setFormPreset({
      mode: 'add-edition',
      openEditionsFor: {
        workKey: edition.workKey,
        title: edition.title,
        author: edition.authors[0] ?? '',
        genre: edition.genre,
      },
    });
  }

  function handleOpenFormManualIsbn(isbn: string) {
    setScannerOpen(false);
    setFormPreset({
      mode: 'create',
      initialManualIsbn: isbn,
    });
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[var(--ink-muted)]">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-[var(--border-stone)] bg-[var(--header-bg)] backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <h1 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)] truncate">
            {user.libraryName}
          </h1>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setFormPreset({ mode: 'create' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink-primary)] hover:opacity-90 px-3 py-1.5 text-xs sm:text-sm font-medium text-[var(--bg-canvas)] transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">{t('Lägg till', 'Add')}</span>
            </button>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label={t('Skanna ISBN', 'Scan ISBN')}
              title={t('Skanna ISBN', 'Scan ISBN')}
              className="p-2 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition cursor-pointer"
            >
              <ScanBarcode className="h-4 w-4" />
            </button>

            <ThemeToggleButton />

            <div className="hidden sm:block">
              <LanguageToggle />
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t('Inställningar', 'Settings')}
              title={t('Inställningar', 'Settings')}
              className="p-2 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label={t('Logga ut', 'Log out')}
              title={t('Logga ut', 'Log out')}
              className="p-2 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 lg:px-8 py-6">
        <LibraryGallery
          books={books}
          stats={stats}
          facets={facets}
          filters={filters}
          loading={loadingBooks}
          onFiltersChange={setFilters}
          onClearFilters={() => setFilters({ ...DEFAULT_FILTERS, sort: filters.sort })}
          onSelectBook={(book) => setSelectedBook(book)}
          onAddBook={() => setFormPreset({ mode: 'create' })}
          onOpenScanner={() => setScannerOpen(true)}
        />
      </main>

      {selectedBook && (
        <BookDetailModal
          bookId={selectedBook.id}
          initialBook={selectedBook}
          onClose={() => setSelectedBook(null)}
          onSelectBook={(b) => setSelectedBook(b)}
          onUpdated={(b) => {
            setSelectedBook(b);
            fetchBooks();
          }}
          onEdit={(b) => {
            setSelectedBook(null);
            setFormPreset({ mode: 'edit', book: b });
          }}
          onAddEdition={(b) => {
            setSelectedBook(null);
            setFormPreset({
              mode: 'add-edition',
              book: b,
              openEditionsFor: {
                workKey: b.workKey,
                title: b.title,
                author: b.authors[0] ?? '',
                genre: b.genre,
              },
            });
          }}
          onDeleted={handleBookDeleted}
        />
      )}

      {formPreset && (
        <BookFormModal
          preset={formPreset}
          existingBooks={books}
          onClose={() => setFormPreset(null)}
          onSaved={handleBookSaved}
          onRequestScanner={() => {
            setFormPreset(null);
            setScannerOpen(true);
          }}
        />
      )}

      {scannerOpen && (
        <IsbnScannerModal
          onClose={() => setScannerOpen(false)}
          onQuickSaved={(book) => {
            fetchBooks();
            showToast(t(`”${book.title}” sparad.`, `“${book.title}” saved.`));
          }}
          onPickOtherEdition={handleOpenEditionsFromScanner}
          onOpenFormManualIsbn={handleOpenFormManualIsbn}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          user={user}
          onClose={() => setSettingsOpen(false)}
          onUserUpdated={(updated) => {
            setUser(updated);
            showToast(t('Inställningarna uppdaterades.', 'Settings updated.'));
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)] px-4 py-2 text-xs sm:text-sm font-medium shadow-lg animate-slide-up">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
