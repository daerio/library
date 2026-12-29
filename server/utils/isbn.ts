export function cleanIsbn(raw: string): string {
  return raw.replace(/[^0-9xX]/g, '').toUpperCase();
}

export function isValidIsbn10(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = s[i];
    const val = ch === 'X' ? 10 : Number(ch);
    sum += val * (10 - i);
  }
  return sum % 11 === 0;
}

export function isValidIsbn13(raw: string): boolean {
  const s = cleanIsbn(raw);
  if (!/^\d{13}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(s[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(s[12]);
}

export function isbn10To13(raw: string): string | null {
  const s = cleanIsbn(raw);
  if (!isValidIsbn10(s)) return null;
  const body = `978${s.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(body[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${body}${check}`;
}

export function isbn13To10(raw: string): string | null {
  const s = cleanIsbn(raw);
  if (!isValidIsbn13(s) || !s.startsWith('978')) return null;
  const body = s.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(body[i]) * (10 - i);
  }
  const rem = 11 - (sum % 11);
  const check = rem === 10 ? 'X' : rem === 11 ? '0' : String(rem);
  return `${body}${check}`;
}

export function normalizeIsbnPair(rawIsbn?: string, rawIsbn13?: string, rawIsbn10?: string): {
  isbn13: string;
  isbn10: string;
} {
  let isbn13 = '';
  let isbn10 = '';

  const candidates = [rawIsbn13, rawIsbn10, rawIsbn]
    .map((v) => (v ? cleanIsbn(v) : ''))
    .filter(Boolean);

  for (const c of candidates) {
    if (c.length === 13 && isValidIsbn13(c) && !isbn13) {
      isbn13 = c;
      const converted = isbn13To10(c);
      if (converted && !isbn10) isbn10 = converted;
    } else if (c.length === 10 && isValidIsbn10(c) && !isbn10) {
      isbn10 = c;
      const converted = isbn10To13(c);
      if (converted && !isbn13) isbn13 = converted;
    }
  }

  // Keep cleaned user input even if checksum failed (e.g. non-standard older books)
  if (!isbn13 && rawIsbn13) isbn13 = cleanIsbn(rawIsbn13);
  if (!isbn10 && rawIsbn10) isbn10 = cleanIsbn(rawIsbn10);

  if (!isbn13 && !isbn10 && rawIsbn) {
    const cleaned = cleanIsbn(rawIsbn);
    if (cleaned.length === 13) isbn13 = cleaned;
    else if (cleaned.length === 10) isbn10 = cleaned;
  }

  return { isbn13, isbn10 };
}

function slugPart(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeWorkKey(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^ol:OL\d+W$/i.test(trimmed)) return `ol:${trimmed.slice(3).toUpperCase()}`;
  const olMatch = trimmed.match(/\/works\/(OL\d+W)/i) ?? trimmed.match(/^(OL\d+W)$/i);
  if (olMatch) return `ol:${olMatch[1].toUpperCase()}`;
  if (trimmed.startsWith('local:')) return trimmed;
  return trimmed;
}

export function buildWorkKey(title: string, authors: string[], externalWorkKey?: string | null): string {
  const normalizedExternal = normalizeWorkKey(externalWorkKey);
  if (normalizedExternal) return normalizedExternal;

  const titleSlug = slugPart(title);
  const firstAuthorSlug = authors.length > 0 ? slugPart(authors[0]) : '';
  return `local:${titleSlug}::${firstAuthorSlug}`;
}
