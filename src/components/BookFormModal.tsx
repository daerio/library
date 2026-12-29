import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  X,
  Search,
  ScanBarcode,
  Loader2,
  ChevronLeft,
  Upload,
  Camera,
  Trash2,
} from 'lucide-react';
import { booksApi, lookupApi } from '../api';
import { BookCover } from './BookCover';
import { useI18n } from '../i18n';
import {
  BOOK_FORMATS,
  BOOK_GENRES,
  BOOK_LANGUAGES,
  type Book,
  type BookInput,
  type LookupEdition,
  type LookupWork,
} from '../types';
import { compressCoverImage } from '../utils/image';
import { cleanIsbn } from '../utils/isbn';

export interface BookFormPreset {
  mode: 'create' | 'edit' | 'add-edition';
  book?: Book;
  openEditionsFor?: { workKey: string; title: string; author: string; genre?: string };
  initialManualIsbn?: string;
}

interface BookFormModalProps {
  preset: BookFormPreset;
  existingBooks: Book[];
  onClose: () => void;
  onSaved: (book: Book, isNew: boolean) => void;
  onRequestScanner: () => void;
}

export function BookFormModal({
  preset,
  existingBooks,
  onClose,
  onSaved,
  onRequestScanner,
}: BookFormModalProps) {
  const { t, displayGenre, displayFormat, displayLanguage } = useI18n();
  const isEdit = preset.mode === 'edit' && Boolean(preset.book);
  const initialBook = preset.book;

  // Single-input search + edition picker state (create / add-edition)
  const [query, setQuery] = useState(preset.initialManualIsbn ?? '');
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [works, setWorks] = useState<LookupWork[]>([]);
  const [selectedWork, setSelectedWork] = useState<LookupWork | null>(null);
  const [editions, setEditions] = useState<LookupEdition[]>([]);
  const [loadingEditions, setLoadingEditions] = useState(false);
  const [savingEditionIdx, setSavingEditionIdx] = useState<number | null>(null);
  const [selectedGenre, setSelectedGenre] = useState(
    preset.openEditionsFor?.genre ?? initialBook?.genre ?? ''
  );
  const [showManual, setShowManual] = useState(isEdit || Boolean(preset.initialManualIsbn));
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Manual / edit fields
  const [title, setTitle] = useState(initialBook?.title ?? '');
  const [authorsText, setAuthorsText] = useState((initialBook?.authors ?? []).join(', '));
  const [genre, setGenre] = useState(initialBook?.genre ?? '');
  const [editionLabel, setEditionLabel] = useState(isEdit ? initialBook?.editionLabel ?? '' : '');
  const [format, setFormat] = useState(isEdit ? initialBook?.format ?? '' : '');
  const [publisher, setPublisher] = useState(isEdit ? initialBook?.publisher ?? '' : '');
  const [publishYear, setPublishYear] = useState(
    isEdit && initialBook?.publishYear ? String(initialBook.publishYear) : ''
  );
  const [language, setLanguage] = useState(isEdit ? initialBook?.language ?? '' : '');
  const [pages, setPages] = useState(isEdit && initialBook?.pages ? String(initialBook.pages) : '');
  const [isbn13, setIsbn13] = useState(
    isEdit ? initialBook?.isbn13 ?? '' : preset.initialManualIsbn ?? ''
  );
  const [notes, setNotes] = useState(isEdit ? initialBook?.notes ?? '' : '');

  // Cover upload (for edit / manual fallback)
  const [existingCoverUrl, setExistingCoverUrl] = useState<string | null>(
    isEdit ? initialBook?.coverUrl ?? null : null
  );
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [pendingCoverPreview, setPendingCoverPreview] = useState<string | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pendingCoverPreview) URL.revokeObjectURL(pendingCoverPreview);
    };
  }, [pendingCoverPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Open directly on edition list when adding another edition
  useEffect(() => {
    if (!preset.openEditionsFor) return;
    const target = preset.openEditionsFor;
    setSelectedWork({
      workKey: target.workKey,
      title: target.title,
      authors: target.author ? [target.author] : [],
      firstPublishYear: null,
      coverUrl: null,
      editionCount: 0,
      sampleIsbn: '',
      sources: [],
    });
    setLoadingEditions(true);
    setLookupError(null);
    lookupApi
      .editions({
        workKey: target.workKey,
        title: target.title,
        author: target.author,
      })
      .then((res) => {
        setEditions(res.editions);
        if (!target.genre) {
          const detected = res.editions.find((e) => e.genre)?.genre ?? '';
          if (detected) setSelectedGenre(detected);
        }
        if (res.editions.length === 0) {
          setLookupError(
            t('Inga upplagor hittades.', 'No editions found.')
          );
        }
      })
      .catch(() =>
        setLookupError(t('Kunde inte hämta upplagor.', 'Could not load editions.'))
      )
      .finally(() => setLoadingEditions(false));
  }, [preset.openEditionsFor, t]);

  async function handleSearch(e?: FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;

    setSearching(true);
    setHasSearched(true);
    setLookupError(null);
    setSelectedWork(null);
    setEditions([]);
    setWorks([]);

    try {
      const cleaned = cleanIsbn(q);
      if (cleaned.length === 10 || cleaned.length === 13) {
        const res = await lookupApi.byIsbn(cleaned);
        if (res.editions.length === 0) {
          setLookupError(t('Inga träffar för detta ISBN.', 'No matches for this ISBN.'));
        } else {
          setSelectedWork({
            workKey: res.editions[0].workKey,
            title: res.editions[0].title,
            authors: res.editions[0].authors,
            firstPublishYear: res.editions[0].publishYear,
            coverUrl: res.editions[0].coverUrl,
            editionCount: res.editions.length,
            sampleIsbn: cleaned,
            sources: [],
          });
          setEditions(res.editions);
          const detected = res.editions.find((ed) => ed.genre)?.genre ?? '';
          if (detected && !selectedGenre) setSelectedGenre(detected);
        }
      } else {
        const res = await lookupApi.search(q);
        setWorks(res.works);
        if (res.works.length === 0) {
          setLookupError(t('Inga böcker hittades.', 'No books found.'));
        }
      }
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : t('Sökningen misslyckades.', 'Search failed.'));
    } finally {
      setSearching(false);
    }
  }

  async function handleSelectWork(work: LookupWork) {
    setSelectedWork(work);
    setLoadingEditions(true);
    setLookupError(null);
    setEditions([]);
    try {
      const res = await lookupApi.editions({
        workKey: work.workKey,
        title: work.title,
        author: work.authors[0] ?? '',
      });
      setEditions(res.editions);
      const detected = res.editions.find((ed) => ed.genre)?.genre ?? '';
      if (detected) setSelectedGenre(detected);
      if (res.editions.length === 0) {
        setTitle(work.title);
        setAuthorsText(work.authors.join(', '));
        setLookupError(t('Inga specifika upplagor hittades.', 'No specific editions found.'));
      }
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : t('Kunde inte hämta upplagor.', 'Could not load editions.')
      );
    } finally {
      setLoadingEditions(false);
    }
  }

  async function handlePickEdition(ed: LookupEdition, idx: number) {
    setSavingEditionIdx(idx);
    setLookupError(null);
    try {
      const payload: BookInput = {
        title: ed.title,
        subtitle: ed.subtitle,
        authors: ed.authors,
        genre: selectedGenre || ed.genre || '',
        isbn13: ed.isbn13,
        isbn10: ed.isbn10,
        workKey: ed.workKey,
        editionLabel: ed.editionLabel,
        format: ed.format,
        publisher: ed.publisher,
        publishYear: ed.publishYear,
        publishPlace: ed.publishPlace,
        language: ed.language,
        pages: ed.pages,
        translator: ed.translator,
        illustrator: ed.illustrator,
        openlibraryEditionKey: ed.openlibraryEditionKey,
        coverUrl: ed.coverUrl,
      };
      const { book } = await booksApi.create(payload);
      onSaved(book, true);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : t('Kunde inte spara boken.', 'Could not save the book.'));
      setSavingEditionIdx(null);
    }
  }

  function openManualFallback() {
    if (selectedWork) {
      if (!title) setTitle(selectedWork.title);
      if (!authorsText && selectedWork.authors.length > 0) {
        setAuthorsText(selectedWork.authors.join(', '));
      }
      if (!genre && selectedGenre) setGenre(selectedGenre);
    } else if (query.trim() && !title) {
      setTitle(query.trim());
    }
    setShowManual(true);
  }

  function handleFileSelected(file: File | undefined | null) {
    if (!file || !file.type.startsWith('image/')) return;
    if (pendingCoverPreview) URL.revokeObjectURL(pendingCoverPreview);
    setPendingCoverFile(file);
    setPendingCoverPreview(URL.createObjectURL(file));
    setRemoveExistingCover(false);
  }

  function clearCover() {
    if (pendingCoverPreview) URL.revokeObjectURL(pendingCoverPreview);
    setPendingCoverFile(null);
    setPendingCoverPreview(null);
    if (existingCoverUrl) setRemoveExistingCover(true);
    setExistingCoverUrl(null);
  }

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError(t('Ange en titel.', 'Please enter a title.'));
      return;
    }

    setSaving(true);
    setError(null);

    const payload: BookInput = {
      title: title.trim(),
      authors: authorsText
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
      genre: genre.trim(),
      isbn13: isbn13.trim(),
      workKey: initialBook?.workKey,
      editionLabel: editionLabel.trim(),
      format: format.trim(),
      publisher: publisher.trim(),
      publishYear: publishYear.trim() ? Number(publishYear.trim()) : null,
      language: language.trim(),
      pages: pages.trim() ? Number(pages.trim()) : null,
      notes: notes.trim(),
    };

    try {
      let saved: Book;
      if (isEdit && initialBook) {
        const res = await booksApi.update(initialBook.id, payload);
        saved = res.book;
        if (removeExistingCover && !pendingCoverFile) {
          const delRes = await booksApi.deleteCover(saved.id);
          saved = delRes.book;
        }
      } else {
        const res = await booksApi.create(payload);
        saved = res.book;
      }

      if (pendingCoverFile) {
        const compressed = await compressCoverImage(pendingCoverFile);
        const upRes = await booksApi.uploadCover(saved.id, compressed.blob, compressed.filename);
        saved = upRes.book;
      }

      onSaved(saved, !isEdit);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Kunde inte spara boken.', 'Could not save the book.'));
    } finally {
      setSaving(false);
    }
  }

  const ownedCountForSelected = selectedWork
    ? existingBooks.filter(
        (b) =>
          (selectedWork.workKey && b.workKey === selectedWork.workKey) ||
          b.title.trim().toLowerCase() === selectedWork.title.trim().toLowerCase()
      ).length
    : 0;

  const previewCoverUrl = pendingCoverPreview || existingCoverUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-bg)] backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-xl bg-[var(--bg-surface)] shadow-xl border border-[var(--border-stone)] overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-stone)]">
          <h2 className="font-serif-display text-lg font-medium text-[var(--ink-primary)]">
            {isEdit
              ? t('Redigera bok', 'Edit book')
              : showManual
                ? t('Lägg till manuellt', 'Add manually')
                : preset.mode === 'add-edition'
                  ? t('Välj upplaga', 'Choose edition')
                  : t('Lägg till bok', 'Add book')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Stäng', 'Close')}
            className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 space-y-4">
          {!showManual ? (
            <>
              {/* Single text input (hidden only when opened directly in add-edition mode) */}
              {preset.mode !== 'add-edition' && (
                <form onSubmit={handleSearch} className="space-y-3">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-muted)]" />
                      <input
                        type="text"
                        autoFocus
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t('Titel och författare…', 'Title and author…')}
                        className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] pl-9 pr-3 py-2.5 text-sm focus:bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searching || !query.trim()}
                      className="inline-flex items-center justify-center rounded-lg bg-[var(--ink-primary)] hover:opacity-90 disabled:opacity-40 px-4 py-2.5 text-sm font-medium text-[var(--bg-canvas)] transition cursor-pointer"
                    >
                      {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : t('Sök', 'Search')}
                    </button>
                  </div>

                  {!hasSearched && !selectedWork && (
                    <button
                      type="button"
                      onClick={onRequestScanner}
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition cursor-pointer"
                    >
                      <ScanBarcode className="h-3.5 w-3.5" />
                      {t('Skanna ISBN istället', 'Scan ISBN instead')}
                    </button>
                  )}
                </form>
              )}

              {lookupError && (
                <p className="text-xs text-[var(--accent-soft-ink)]">{lookupError}</p>
              )}

              {/* Step A: Book matches */}
              {!selectedWork && works.length > 0 && (
                <div className="divide-y divide-[var(--border-stone)] border-t border-b border-[var(--border-stone)]">
                  {works.map((w) => (
                    <button
                      key={`${w.workKey}-${w.title}`}
                      type="button"
                      onClick={() => handleSelectWork(w)}
                      className="w-full flex items-center gap-3 py-2.5 px-1 text-left hover:bg-[var(--bg-muted)]/60 transition cursor-pointer"
                    >
                      <div className="w-9 shrink-0">
                        <BookCover title={w.title} authors={w.authors} coverUrl={w.coverUrl} size="xs" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                          {w.title}
                        </div>
                        <div className="text-xs text-[var(--ink-secondary)] truncate">
                          {[w.authors.join(', '), w.firstPublishYear].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Step B: Edition list */}
              {selectedWork && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {works.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWork(null);
                            setEditions([]);
                            setLookupError(null);
                          }}
                          className="p-1 -ml-1 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                          aria-label={t('Tillbaka', 'Back')}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                      )}
                      <span className="text-sm font-medium text-[var(--ink-primary)] truncate">
                        {selectedWork.title}
                      </span>
                    </div>

                    <select
                      value={selectedGenre}
                      onChange={(e) => setSelectedGenre(e.target.value)}
                      aria-label={t('Genre', 'Genre')}
                      className="shrink-0 rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--ink-primary)] focus:outline-none cursor-pointer"
                    >
                      <option value="">{t('Genre…', 'Genre…')}</option>
                      {BOOK_GENRES.map((g) => (
                        <option key={g} value={g}>
                          {displayGenre(g)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {ownedCountForSelected > 0 && (
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {t(
                        `Du äger redan ${ownedCountForSelected} ${ownedCountForSelected === 1 ? 'upplaga' : 'upplagor'} av denna bok.`,
                        `You already own ${ownedCountForSelected} ${ownedCountForSelected === 1 ? 'edition' : 'editions'} of this book.`
                      )}
                    </p>
                  )}

                  {loadingEditions ? (
                    <div className="flex items-center justify-center py-8 text-[var(--ink-muted)]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  ) : editions.length > 0 ? (
                    <div className="divide-y divide-[var(--border-stone)] border-t border-b border-[var(--border-stone)]">
                      {editions.map((ed, idx) => (
                        <button
                          key={`${ed.isbn13 || ed.openlibraryEditionKey || idx}-${ed.source}`}
                          type="button"
                          disabled={savingEditionIdx !== null}
                          onClick={() => handlePickEdition(ed, idx)}
                          className="w-full flex items-center gap-3 py-2.5 px-1 text-left hover:bg-[var(--bg-muted)]/60 disabled:opacity-50 transition cursor-pointer"
                        >
                          <div className="w-9 shrink-0">
                            <BookCover title={ed.title} authors={ed.authors} coverUrl={ed.coverUrl} size="xs" />
                          </div>
                          <div className="flex-1 min-w-0 text-xs">
                            <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                              {ed.editionLabel ||
                                (ed.format ? displayFormat(ed.format) : '') ||
                                ed.publisher ||
                                t('Utgåva', 'Edition')}
                            </div>
                            <div className="text-[var(--ink-secondary)] truncate">
                              {[
                                ed.format && ed.editionLabel ? displayFormat(ed.format) : '',
                                ed.publisher,
                                ed.publishYear,
                                ed.language ? displayLanguage(ed.language) : '',
                                ed.pages ? `${ed.pages} ${t('s.', 'p.')}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </div>
                            {(ed.isbn13 || ed.isbn10) && (
                              <div className="font-mono text-[10px] text-[var(--ink-muted)]">
                                {ed.isbn13 || ed.isbn10}
                              </div>
                            )}
                          </div>
                          {savingEditionIdx === idx && (
                            <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-muted)] shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Discreet fallback link shown only after searching or in add-edition */}
              {(hasSearched || preset.mode === 'add-edition') && !searching && !loadingEditions && (
                <div className="pt-1 flex items-center justify-between text-xs text-[var(--ink-muted)]">
                  <button
                    type="button"
                    onClick={openManualFallback}
                    className="hover:text-[var(--ink-primary)] underline cursor-pointer"
                  >
                    {t('Hittar inte din upplaga? Lägg till manuellt', "Can't find your edition? Add manually")}
                  </button>
                  <button
                    type="button"
                    onClick={onRequestScanner}
                    className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <ScanBarcode className="h-3.5 w-3.5" />
                    {t('Skanna', 'Scan')}
                  </button>
                </div>
              )}
            </>
          ) : (
            /* Minimal manual add / edit form */
            <form id="book-manual-form" onSubmit={handleManualSubmit} className="space-y-3.5">
              {error && (
                <div className="rounded-lg border border-[var(--danger-soft-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-ink)]">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Titel *', 'Title *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Författare', 'Author(s)')}
                  </label>
                  <input
                    type="text"
                    value={authorsText}
                    onChange={(e) => setAuthorsText(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Genre', 'Genre')}
                  </label>
                  <select
                    value={genre}
                    onChange={(e) => setGenre(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2.5 py-2 text-sm focus:outline-none"
                  >
                    <option value="">{t('Välj genre…', 'Select genre…')}</option>
                    {BOOK_GENRES.map((g) => (
                      <option key={g} value={g}>
                        {displayGenre(g)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Format', 'Format')}
                  </label>
                  <input
                    type="text"
                    list="minimal-format-opts"
                    value={format}
                    onChange={(e) => setFormat(e.target.value)}
                    placeholder={t('Inbunden, Pocket…', 'Hardcover, Paperback…')}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none"
                  />
                  <datalist id="minimal-format-opts">
                    {BOOK_FORMATS.map((f) => (
                      <option key={f} value={displayFormat(f)} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Upplaga', 'Edition')}
                  </label>
                  <input
                    type="text"
                    value={editionLabel}
                    onChange={(e) => setEditionLabel(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('År', 'Year')}
                  </label>
                  <input
                    type="number"
                    min={1000}
                    max={2100}
                    value={publishYear}
                    onChange={(e) => setPublishYear(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Förlag', 'Publisher')}
                  </label>
                  <input
                    type="text"
                    value={publisher}
                    onChange={(e) => setPublisher(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                    {t('Språk', 'Language')}
                  </label>
                  <input
                    type="text"
                    list="minimal-lang-opts"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none"
                  />
                  <datalist id="minimal-lang-opts">
                    {BOOK_LANGUAGES.map((l) => (
                      <option key={l} value={displayLanguage(l)} />
                    ))}
                  </datalist>
                </div>

                {isEdit && (
                  <>
                    <div>
                      <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                        {t('Sidor', 'Pages')}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30000}
                        value={pages}
                        onChange={(e) => setPages(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                        ISBN-13
                      </label>
                      <input
                        type="text"
                        value={isbn13}
                        onChange={(e) => setIsbn13(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-mono focus:outline-none"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[11px] text-[var(--ink-muted)] mb-1">
                        {t('Anteckningar', 'Notes')}
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-3 py-2 text-sm focus:outline-none resize-y"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Minimal cover picker */}
              <div className="flex items-center gap-3 pt-1">
                <div className="w-12 shrink-0">
                  <BookCover title={title || 'Bok'} coverUrl={previewCoverUrl} size="xs" />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-stone)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {t('Bild', 'Image')}
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-stone)] px-2.5 py-1.5 text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {t('Fota', 'Photo')}
                  </button>
                  {previewCoverUrl && (
                    <button
                      type="button"
                      onClick={clearCover}
                      className="p-1.5 rounded-md text-[var(--danger-ink)] hover:bg-[var(--danger-hover)] cursor-pointer"
                      aria-label={t('Ta bort bild', 'Remove image')}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-stone)]">
                {!isEdit ? (
                  <button
                    type="button"
                    onClick={() => setShowManual(false)}
                    className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {t('← Tillbaka till sök', '← Back to search')}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg border border-[var(--border-stone)] px-3.5 py-1.5 text-xs sm:text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  >
                    {t('Avbryt', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink-primary)] hover:opacity-90 disabled:opacity-50 px-4 py-1.5 text-xs sm:text-sm font-medium text-[var(--bg-canvas)] cursor-pointer"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {t('Spara', 'Save')}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
