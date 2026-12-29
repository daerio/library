import { useState } from 'react';
import { useI18n } from '../i18n';

const COVER_PALETTES = [
  { bg: 'from-[#284239] to-[#1d3029]', accent: '#d9c59a', text: '#f6f1e6' },
  { bg: 'from-[#6b3428] to-[#4c2219]', accent: '#e7c9a9', text: '#fbf5ee' },
  { bg: 'from-[#2c3f59] to-[#1e2c40]', accent: '#c9d6e8', text: '#f4f7fa' },
  { bg: 'from-[#5c4732] to-[#3f3021]', accent: '#e2cba5', text: '#f9f4eb' },
  { bg: 'from-[#4a3a52] to-[#322638]', accent: '#d8c7df', text: '#f7f3f9' },
  { bg: 'from-[#354c4f] to-[#233436]', accent: '#c0dad9', text: '#f2f7f7' },
  { bg: 'from-[#704b24] to-[#503417]', accent: '#ebd4ae', text: '#fbf6ec' },
  { bg: 'from-[#3c3f37] to-[#282a24]', accent: '#d6d4c4', text: '#f5f4ef' },
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

interface BookCoverProps {
  title: string;
  authors?: string[];
  format?: string;
  coverUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export function BookCover({
  title,
  authors = [],
  format,
  coverUrl,
  size = 'md',
  className = '',
}: BookCoverProps) {
  const { t, displayFormat } = useI18n();
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(coverUrl && !failed);
  const palette = COVER_PALETTES[hashString(`${title}::${authors[0] ?? ''}`) % COVER_PALETTES.length];

  const titleClasses =
    size === 'xs'
      ? 'text-[9px] leading-tight line-clamp-2'
      : size === 'sm'
        ? 'text-[11px] leading-tight line-clamp-3'
        : size === 'lg'
          ? 'text-2xl leading-snug line-clamp-4'
          : 'text-base leading-snug line-clamp-4';

  const authorClasses =
    size === 'xs'
      ? 'hidden'
      : size === 'sm'
        ? 'text-[9px] line-clamp-1'
        : size === 'lg'
          ? 'text-sm line-clamp-2'
          : 'text-xs line-clamp-1';

  const paddingClasses =
    size === 'xs' ? 'p-1.5' : size === 'sm' ? 'p-2' : size === 'lg' ? 'p-6' : 'p-4';

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-[4px] ${
        size === 'lg' ? 'book-shadow-lg' : 'book-shadow'
      } select-none ${className}`}
    >
      {showImage ? (
        <>
          <img
            src={coverUrl!}
            alt={t(`Omslag för ${title}`, `Cover for ${title}`)}
            loading="lazy"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
          <div className="book-spine-sheen pointer-events-none absolute inset-0" />
        </>
      ) : (
        <div
          className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${palette.bg} ${paddingClasses}`}
          style={{ color: palette.text }}
        >
          <div className="book-spine-sheen pointer-events-none absolute inset-0" />
          <div
            className="relative flex-1 border-t border-b py-2 flex flex-col justify-center"
            style={{ borderColor: `${palette.accent}44` }}
          >
            <div className={`font-serif-display font-semibold tracking-tight ${titleClasses}`}>
              {title}
            </div>
            {authors.length > 0 && (
              <div
                className={`mt-1.5 opacity-85 ${authorClasses}`}
                style={{ color: palette.accent }}
              >
                {authors.join(', ')}
              </div>
            )}
          </div>
          {format && size !== 'xs' && (
            <div
              className="relative pt-1.5 text-[10px] font-medium uppercase tracking-wider opacity-75 truncate"
              style={{ color: palette.accent }}
            >
              {displayFormat(format)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
