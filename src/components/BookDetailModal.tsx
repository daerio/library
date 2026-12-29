import { useEffect, useRef, useState } from 'react';
import { X, Pencil, Trash2, Plus, Loader2, Camera, Upload } from 'lucide-react';
import { booksApi } from '../api';
import { BookCover } from './BookCover';
import { useI18n } from '../i18n';
import { BOOK_GENRES, type Book } from '../types';
import { compressCoverImage } from '../utils/image';
import { formatIsbn } from '../utils/isbn';

interface BookDetailModalProps {
  bookId: string;
  initialBook?: Book;
  onClose: () => void;
  onSelectBook: (book: Book) => void;
  onUpdated: (book: Book) => void;
  onEdit: (book: Book) => void;
  onAddEdition: (book: Book) => void;
  onDeleted: (id: string) => void;
}

export function BookDetailModal({
  bookId,
  initialBook,
  onClose,
  onSelectBook,
  onUpdated,
  onEdit,
  onAddEdition,
  onDeleted,
}: BookDetailModalProps) {
  const { t, displayGenre, displayFormat, displayLanguage } = useI18n();
  const [book, setBook] = useState<Book | null>(initialBook ?? null);
  const [siblings, setSiblings] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingGenre, setSavingGenre] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setConfirmDelete(false);
    setError(null);
    booksApi
      .get(bookId)
      .then((res) => {
        if (!active) return;
        setBook(res.book);
        setSiblings(res.siblingEditions);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : t('Kunde inte hämta boken.', 'Could not load the book.')
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookId, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleGenreChange(nextGenre: string) {
    if (!book) return;
    setSavingGenre(true);
    try {
      const { book: updated } = await booksApi.update(book.id, {
        title: book.title,
        subtitle: book.subtitle,
        authors: book.authors,
        genre: nextGenre,
        isbn13: book.isbn13,
        isbn10: book.isbn10,
        workKey: book.workKey,
        editionLabel: book.editionLabel,
        format: book.format,
        publisher: book.publisher,
        publishYear: book.publishYear,
        publishPlace: book.publishPlace,
        language: book.language,
        pages: book.pages,
        translator: book.translator,
        illustrator: book.illustrator,
        openlibraryEditionKey: book.openlibraryEditionKey,
        condition: book.condition,
        shelfLocation: book.shelfLocation,
        tags: book.tags,
        notes: book.notes,
        acquiredDate: book.acquiredDate,
      });
      setBook(updated);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Kunde inte uppdatera genre.', 'Could not update genre.'));
    } finally {
      setSavingGenre(false);
    }
  }

  async function handleCoverSelected(file: File | undefined | null) {
    if (!file || !book || !file.type.startsWith('image/')) return;
    setUploadingCover(true);
    setError(null);
    try {
      const compressed = await compressCoverImage(file);
      const { book: updated } = await booksApi.uploadCover(book.id, compressed.blob, compressed.filename);
      setBook(updated);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Kunde inte ladda upp bilden.', 'Could not upload image.'));
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleDelete() {
    if (!book) return;
    setDeleting(true);
    try {
      await booksApi.remove(book.id);
      onDeleted(book.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('Kunde inte ta bort boken.', 'Could not delete the book.')
      );
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop-bg)] backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-xl bg-[var(--bg-surface)] shadow-xl border border-[var(--border-stone)] overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal close bar */}
        <div className="flex items-center justify-end px-4 pt-3 pb-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Stäng', 'Close')}
            className="p-1.5 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 px-6 pb-6 pt-1">
          {error && (
            <div className="mb-4 rounded-lg border border-[var(--danger-soft-border)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger-ink)]">
              {error}
            </div>
          )}

          {loading && !book ? (
            <div className="flex items-center justify-center py-16 text-[var(--ink-muted)]">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : book ? (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-12 gap-6">
                {/* Cover + discreet direct photo upload */}
                <div className="sm:col-span-4 max-w-[180px] sm:max-w-none mx-auto sm:mx-0 w-full space-y-2.5">
                  <BookCover
                    title={book.title}
                    authors={book.authors}
                    format={book.format}
                    coverUrl={book.coverUrl}
                    size="lg"
                  />
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                    >
                      {uploadingCover ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                      {t('Byt bild', 'Upload')}
                    </button>
                    <span className="text-[var(--border-strong)]">·</span>
                    <button
                      type="button"
                      disabled={uploadingCover}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="h-3 w-3" />
                      {t('Fota', 'Photo')}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleCoverSelected(e.target.files?.[0])}
                    />
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => handleCoverSelected(e.target.files?.[0])}
                    />
                  </div>
                </div>

                {/* Details */}
                <div className="sm:col-span-8 space-y-4">
                  <div>
                    <h2 className="font-serif-display text-2xl font-medium leading-tight text-[var(--ink-primary)]">
                      {book.title}
                    </h2>
                    {book.subtitle && (
                      <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">{book.subtitle}</p>
                    )}
                    {book.authors.length > 0 && (
                      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                        {book.authors.join(', ')}
                      </p>
                    )}
                  </div>

                  {/* Quick inline genre selector */}
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[var(--ink-muted)]">{t('Genre', 'Genre')}</label>
                    <select
                      value={book.genre}
                      disabled={savingGenre}
                      onChange={(e) => handleGenreChange(e.target.value)}
                      className="rounded-md border border-[var(--border-stone)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--ink-primary)] focus:outline-none cursor-pointer disabled:opacity-60"
                    >
                      <option value="">{t('Ingen genre', 'No genre')}</option>
                      {BOOK_GENRES.map((g) => (
                        <option key={g} value={g}>
                          {displayGenre(g)}
                        </option>
                      ))}
                    </select>
                    {savingGenre && <Loader2 className="h-3 w-3 animate-spin text-[var(--ink-muted)]" />}
                  </div>

                  {/* Bibliographic details */}
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-3 border-t border-[var(--border-stone)] text-sm">
                    <DetailItem label={t('Upplaga', 'Edition')} value={book.editionLabel} />
                    <DetailItem
                      label={t('Format', 'Format')}
                      value={book.format ? displayFormat(book.format) : ''}
                    />
                    <DetailItem label={t('Förlag', 'Publisher')} value={book.publisher} />
                    <DetailItem
                      label={t('Utgivningsår', 'Year')}
                      value={book.publishYear ? String(book.publishYear) : ''}
                    />
                    <DetailItem
                      label={t('Språk', 'Language')}
                      value={book.language ? displayLanguage(book.language) : ''}
                    />
                    <DetailItem
                      label={t('Sidor', 'Pages')}
                      value={book.pages ? String(book.pages) : ''}
                    />
                    <DetailItem
                      label="ISBN-13"
                      value={book.isbn13 ? formatIsbn(book.isbn13) : ''}
                      mono
                    />
                    <DetailItem label="ISBN-10" value={book.isbn10} mono />
                    <DetailItem label={t('Översättare', 'Translator')} value={book.translator} />
                    <DetailItem label={t('Illustratör', 'Illustrator')} value={book.illustrator} />
                  </dl>

                  {book.notes && (
                    <p className="pt-3 border-t border-[var(--border-stone)] text-sm text-[var(--ink-secondary)] whitespace-pre-wrap leading-relaxed">
                      {book.notes}
                    </p>
                  )}
                </div>
              </div>

              {/* Other owned editions */}
              {siblings.length > 0 && (
                <div className="pt-4 border-t border-[var(--border-stone)] space-y-2">
                  <div className="text-xs font-medium text-[var(--ink-muted)]">
                    {t('Andra upplagor du äger', 'Other editions you own')}
                  </div>
                  <div className="divide-y divide-[var(--border-stone)]">
                    {siblings.map((sib) => (
                      <button
                        key={sib.id}
                        type="button"
                        onClick={() => onSelectBook(sib)}
                        className="w-full flex items-center gap-3 py-2 text-left hover:bg-[var(--bg-muted)]/60 rounded transition cursor-pointer"
                      >
                        <div className="w-8 shrink-0">
                          <BookCover title={sib.title} coverUrl={sib.coverUrl} size="xs" />
                        </div>
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-medium text-[var(--ink-primary)] truncate">
                            {sib.editionLabel ||
                              (sib.format ? displayFormat(sib.format) : '') ||
                              t('Annan upplaga', 'Another edition')}
                          </div>
                          <div className="text-[var(--ink-muted)] truncate">
                            {[sib.format ? displayFormat(sib.format) : '', sib.publishYear, sib.publisher]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        {book && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 border-t border-[var(--border-stone)]">
            {confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--danger-ink)]">
                  {t('Ta bort?', 'Delete?')}
                </span>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className="rounded-md bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {t('Ja', 'Yes')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-md border border-[var(--border-stone)] px-2.5 py-1 text-xs text-[var(--ink-secondary)] cursor-pointer"
                >
                  {t('Nej', 'No')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--danger-ink)] transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('Ta bort', 'Delete')}
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onAddEdition(book)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-stone)] hover:bg-[var(--bg-muted)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {t('Ny upplaga', 'Add edition')}
              </button>
              <button
                type="button"
                onClick={() => onEdit(book)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--ink-primary)] hover:opacity-90 px-3 py-1.5 text-xs font-medium text-[var(--bg-canvas)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('Redigera', 'Edit')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailItem({
  label,
  value,
  mono = false,
}: {
  label: string;
  value?: string | null;
  mono?: boolean;
}) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-[var(--ink-muted)]">{label}</dt>
      <dd className={`mt-0.5 text-[var(--ink-primary)] break-words ${mono ? 'font-mono text-xs' : 'text-sm'}`}>
        {value}
      </dd>
    </div>
  );
}
