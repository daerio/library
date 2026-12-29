import { BookCover } from './BookCover';
import { useI18n } from '../i18n';
import type { Book } from '../types';

interface BookCardProps {
  book: Book;
  editionCount?: number;
  grouped?: boolean;
  onClick: () => void;
}

export function BookCard({ book, editionCount, grouped = false, onClick }: BookCardProps) {
  const { t, displayFormat, displayGenre } = useI18n();
  const showEditionBadge = editionCount ? editionCount > 1 : book.siblingEditionCount > 0;
  const totalEditions = editionCount ?? book.siblingEditionCount + 1;

  const metaParts = [
    book.publishYear ? String(book.publishYear) : '',
    book.editionLabel || (book.format ? displayFormat(book.format) : ''),
  ].filter(Boolean);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group text-left flex flex-col w-full focus:outline-none cursor-pointer"
    >
      <div
        className={`relative w-full transition-transform duration-150 group-hover:-translate-y-0.5 ${
          grouped && totalEditions > 1 ? 'pr-1.5 pb-1.5' : ''
        }`}
      >
        <div className={grouped && totalEditions > 1 ? 'book-stack-shadow rounded-[4px]' : ''}>
          <BookCover
            title={book.title}
            authors={book.authors}
            format={book.format}
            coverUrl={book.coverUrl}
            size="md"
          />
        </div>

        {showEditionBadge && (
          <span
            className="absolute top-1.5 right-1.5 inline-flex items-center justify-center rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs"
            title={t(
              `${totalEditions} upplagor`,
              `${totalEditions} editions`
            )}
          >
            {totalEditions}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex flex-col min-w-0">
        <h3 className="font-serif-display text-[14px] font-medium leading-snug text-[var(--ink-primary)] line-clamp-2 group-hover:text-[var(--accent)] transition-colors">
          {book.title}
        </h3>
        {book.authors.length > 0 && (
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)] truncate">
            {book.authors.join(', ')}
          </p>
        )}
        {(metaParts.length > 0 || book.genre) && (
          <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] truncate">
            {[metaParts.join(' · '), book.genre ? displayGenre(book.genre) : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
    </button>
  );
}

export function BookListRow({ book, onClick }: { book: Book; onClick: () => void }) {
  const { t, displayFormat, displayGenre } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full text-left flex items-center gap-3.5 py-2.5 px-2 border-b border-[var(--border-stone)] last:border-b-0 hover:bg-[var(--bg-muted)]/60 transition cursor-pointer"
    >
      <div className="w-10 shrink-0">
        <BookCover title={book.title} authors={book.authors} coverUrl={book.coverUrl} size="xs" />
      </div>

      <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-serif-display text-sm font-medium text-[var(--ink-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
              {book.title}
            </h3>
            {book.siblingEditionCount > 0 && (
              <span className="text-[10px] text-[var(--ink-muted)] shrink-0">
                ({book.siblingEditionCount + 1} {t('uppl.', 'ed.')})
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ink-secondary)] truncate">
            {book.authors.join(', ') || t('Okänd författare', 'Unknown author')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--ink-muted)] shrink-0">
          {book.genre && <span>{displayGenre(book.genre)}</span>}
          {book.editionLabel && <span>{book.editionLabel}</span>}
          {book.format && <span>{displayFormat(book.format)}</span>}
          {book.publishYear && <span>{book.publishYear}</span>}
        </div>
      </div>
    </button>
  );
}
