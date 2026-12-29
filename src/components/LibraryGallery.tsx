import { useMemo, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  LayoutGrid,
  List,
  Layers,
  X,
  Plus,
  ScanBarcode,
} from 'lucide-react';
import { BookCard, BookListRow } from './BookCard';
import { useI18n } from '../i18n';
import {
  BOOK_GENRES,
  SORT_OPTIONS,
  type Book,
  type BookFilters,
  type BookSort,
  type LibraryFacets,
  type LibraryStats,
} from '../types';

interface LibraryGalleryProps {
  books: Book[];
  stats: LibraryStats;
  facets: LibraryFacets;
  filters: BookFilters;
  loading: boolean;
  onFiltersChange: (next: BookFilters) => void;
  onClearFilters: () => void;
  onSelectBook: (book: Book) => void;
  onAddBook: () => void;
  onOpenScanner: () => void;
}

export function LibraryGallery({
  books,
  stats,
  facets,
  filters,
  loading,
  onFiltersChange,
  onClearFilters,
  onSelectBook,
  onAddBook,
  onOpenScanner,
}: LibraryGalleryProps) {
  const { t, sortLabel, displayGenre, displayFormat, displayLanguage } = useI18n();
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [groupEditions, setGroupEditions] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const genreOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const g of [...facets.genres, ...BOOK_GENRES]) {
      const key = g.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(g);
      }
    }
    return out;
  }, [facets.genres]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.format) count++;
    if (filters.language) count++;
    if (filters.publisher) count++;
    if (filters.yearFrom) count++;
    if (filters.yearTo) count++;
    if (filters.onlyMultiEdition) count++;
    return count;
  }, [filters]);

  const groupedItems = useMemo(() => {
    if (!groupEditions) return books.map((book) => ({ book, count: book.siblingEditionCount + 1 }));
    const seen = new Map<string, { book: Book; count: number }>();
    const list: Array<{ book: Book; count: number }> = [];
    for (const book of books) {
      const existing = seen.get(book.workKey);
      if (existing) {
        existing.count += 1;
      } else {
        const entry = { book, count: 1 };
        seen.set(book.workKey, entry);
        list.push(entry);
      }
    }
    return list;
  }, [books, groupEditions]);

  function update<K extends keyof BookFilters>(key: K, value: BookFilters[K]) {
    onFiltersChange({ ...filters, [key]: value });
  }

  const shownCount = viewMode === 'grid' && groupEditions ? groupedItems.length : books.length;
  const hasAnyFilter = Boolean(filters.q || filters.genre || activeFilterCount > 0);

  return (
    <div className="space-y-6">
      {/* Minimal inline toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => update('q', e.target.value)}
              placeholder={t('Sök i biblioteket…', 'Search library…')}
              className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] pl-9 pr-8 py-2 text-sm focus:border-[var(--border-strong)] focus:outline-none"
            />
            {filters.q && (
              <button
                type="button"
                onClick={() => update('q', '')}
                aria-label={t('Rensa sökning', 'Clear search')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-[var(--bg-muted)] text-[var(--ink-muted)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Genre quick filter */}
            <select
              value={filters.genre}
              onChange={(e) => update('genre', e.target.value)}
              aria-label={t('Filtrera på genre', 'Filter by genre')}
              className="rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs sm:text-sm text-[var(--ink-primary)] focus:border-[var(--border-strong)] focus:outline-none cursor-pointer"
            >
              <option value="">{t('Alla genrer', 'All genres')}</option>
              {genreOptions.map((g) => (
                <option key={g} value={g}>
                  {displayGenre(g)}
                </option>
              ))}
            </select>

            {/* Sort */}
            <select
              value={filters.sort}
              onChange={(e) => update('sort', e.target.value as BookSort)}
              aria-label={t('Sortera böcker', 'Sort books')}
              className="rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs sm:text-sm text-[var(--ink-primary)] focus:border-[var(--border-strong)] focus:outline-none cursor-pointer"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {sortLabel(opt.value)}
                </option>
              ))}
            </select>

            {/* More filters toggle */}
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-label={t('Fler filter', 'More filters')}
              title={t('Fler filter', 'More filters')}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs sm:text-sm transition cursor-pointer ${
                filtersOpen || activeFilterCount > 0
                  ? 'border-[var(--ink-primary)] bg-[var(--bg-muted)] text-[var(--ink-primary)]'
                  : 'border-[var(--border-stone)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {activeFilterCount > 0 && <span className="text-[11px] font-medium">{activeFilterCount}</span>}
            </button>

            {viewMode === 'grid' && stats.multiEditionWorks > 0 && (
              <button
                type="button"
                onClick={() => setGroupEditions((v) => !v)}
                aria-label={t('Gruppera upplagor', 'Group editions')}
                title={t('Gruppera upplagor', 'Group editions')}
                className={`p-2 rounded-lg border transition cursor-pointer ${
                  groupEditions
                    ? 'border-[var(--ink-primary)] bg-[var(--bg-muted)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-stone)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Layers className="h-4 w-4" />
              </button>
            )}

            <div className="inline-flex rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label={t('Gallerivy', 'Gallery view')}
                title={t('Gallerivy', 'Gallery view')}
                className={`p-1.5 rounded transition cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[var(--bg-muted)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label={t('Listvy', 'List view')}
                title={t('Listvy', 'List view')}
                className={`p-1.5 rounded transition cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[var(--bg-muted)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible secondary filters */}
        {filtersOpen && (
          <div className="rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 animate-fade-in">
            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                {t('Format', 'Format')}
              </label>
              <select
                value={filters.format}
                onChange={(e) => update('format', e.target.value)}
                className="w-full rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs sm:text-sm"
              >
                <option value="">{t('Alla', 'All')}</option>
                {facets.formats.map((f) => (
                  <option key={f} value={f}>
                    {displayFormat(f)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                {t('Språk', 'Language')}
              </label>
              <select
                value={filters.language}
                onChange={(e) => update('language', e.target.value)}
                className="w-full rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs sm:text-sm"
              >
                <option value="">{t('Alla', 'All')}</option>
                {facets.languages.map((l) => (
                  <option key={l} value={l}>
                    {displayLanguage(l)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                {t('Förlag', 'Publisher')}
              </label>
              <select
                value={filters.publisher}
                onChange={(e) => update('publisher', e.target.value)}
                className="w-full rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs sm:text-sm"
              >
                <option value="">{t('Alla', 'All')}</option>
                {facets.publishers.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                {t('År (från – till)', 'Year (from – to)')}
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  placeholder="1900"
                  value={filters.yearFrom}
                  onChange={(e) => update('yearFrom', e.target.value)}
                  className="w-full rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs sm:text-sm"
                />
                <span className="text-[var(--ink-muted)] text-xs">–</span>
                <input
                  type="number"
                  placeholder="2026"
                  value={filters.yearTo}
                  onChange={(e) => update('yearTo', e.target.value)}
                  className="w-full rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="col-span-2 sm:col-span-4 flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filters.onlyMultiEdition}
                  onChange={(e) => update('onlyMultiEdition', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[var(--border-strong)]"
                />
                {t('Endast flera upplagor', 'Multiple editions only')}
              </label>

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline cursor-pointer"
                >
                  {t('Rensa filter', 'Clear filters')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Quiet count line */}
        {stats.totalBooks > 0 && (
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>
              {shownCount}{' '}
              {viewMode === 'grid' && groupEditions
                ? shownCount === 1
                  ? t('titel', 'title')
                  : t('titlar', 'titles')
                : shownCount === 1
                  ? t('bok', 'book')
                  : t('böcker', 'books')}
              {hasAnyFilter && ` (${t(`av ${stats.totalBooks}`, `of ${stats.totalBooks}`)})`}
            </span>
            {hasAnyFilter && (
              <button
                type="button"
                onClick={onClearFilters}
                className="hover:text-[var(--ink-primary)] underline cursor-pointer"
              >
                {t('Rensa', 'Clear')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      {loading && books.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-7">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="animate-pulse space-y-2">
              <div className="aspect-[2/3] w-full rounded bg-[var(--bg-muted)]" />
              <div className="h-3.5 w-4/5 rounded bg-[var(--bg-muted)]" />
              <div className="h-3 w-3/5 rounded bg-[var(--bg-muted)]/70" />
            </div>
          ))}
        </div>
      ) : stats.totalBooks === 0 ? (
        <div className="py-24 text-center space-y-5">
          <p className="text-sm text-[var(--ink-secondary)]">
            {t('Inga böcker i biblioteket än.', 'No books in your library yet.')}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={onAddBook}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink-primary)] hover:opacity-90 px-4 py-2 text-sm font-medium text-[var(--bg-canvas)] transition cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {t('Lägg till bok', 'Add book')}
            </button>
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-stone)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)] px-4 py-2 text-sm font-medium text-[var(--ink-primary)] transition cursor-pointer"
            >
              <ScanBarcode className="h-4 w-4" />
              {t('Skanna ISBN', 'Scan ISBN')}
            </button>
          </div>
        </div>
      ) : books.length === 0 ? (
        <div className="py-16 text-center space-y-3">
          <p className="text-sm text-[var(--ink-secondary)]">
            {t('Inga träffar.', 'No matching books.')}
          </p>
          <button
            type="button"
            onClick={onClearFilters}
            className="text-xs text-[var(--ink-primary)] underline cursor-pointer"
          >
            {t('Rensa filter', 'Clear filters')}
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-8">
          {groupedItems.map(({ book, count }) => (
            <BookCard
              key={book.id}
              book={book}
              editionCount={groupEditions ? count : undefined}
              grouped={groupEditions}
              onClick={() => onSelectBook(book)}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border-stone)] bg-[var(--bg-surface)] px-3">
          {books.map((book) => (
            <BookListRow key={book.id} book={book} onClick={() => onSelectBook(book)} />
          ))}
        </div>
      )}
    </div>
  );
}
