import type { LookupEdition, LookupWork } from '../types.js';
import { buildWorkKey, cleanIsbn, normalizeIsbnPair, normalizeWorkKey } from '../utils/isbn.js';

const FETCH_TIMEOUT_MS = 6000;
const USER_AGENT = 'BokhyllanLibrary/1.0 (personal-book-catalog)';

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function toStringArray(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed ? [trimmed] : [];
  }
  return [];
}

function extractYear(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1000 && raw <= 2100) {
    return raw;
  }
  if (typeof raw === 'string') {
    const match = raw.match(/\b(1[4-9]\d{2}|20\d{2}|2100)\b/);
    if (match) return Number(match[1]);
  }
  return null;
}

function extractPages(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw < 30000) return raw;
  if (typeof raw === 'string') {
    const match = raw.match(/\b(\d{1,5})\b/);
    if (match) {
      const n = Number(match[1]);
      if (n > 0 && n < 30000) return n;
    }
  }
  return null;
}

function normalizeLanguage(raw: unknown): string {
  const s = (Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? ''))
    .trim()
    .toLowerCase();
  if (!s) return '';
  if (s === 'sv' || s === 'swe' || s.includes('/swe') || s === 'swedish' || s === 'svenska') return 'Svenska';
  if (s === 'en' || s === 'eng' || s.includes('/eng') || s === 'english' || s === 'engelska') return 'Engelska';
  if (s === 'no' || s === 'nor' || s === 'nob' || s === 'nno' || s === 'norska') return 'Norska';
  if (s === 'da' || s === 'dan' || s === 'danska') return 'Danska';
  if (s === 'fi' || s === 'fin' || s === 'finska') return 'Finska';
  if (s === 'de' || s === 'ger' || s === 'deu' || s === 'tyska') return 'Tyska';
  if (s === 'fr' || s === 'fre' || s === 'fra' || s === 'franska') return 'Franska';
  if (s === 'es' || s === 'spa' || s === 'spanska') return 'Spanska';
  if (s === 'it' || s === 'ita' || s === 'italienska') return 'Italienska';
  const cleaned = s.replace('/languages/', '');
  return cleaned.length <= 24 ? cleaned : '';
}

function normalizeFormat(raw: unknown): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s.includes('pocket') || s.includes('mass market')) return 'Pocket';
  if (s.includes('storpocket')) return 'Storpocket';
  if (s.includes('inbunden') || s.includes('hardcover') || s.includes('hardback') || s.includes('cloth')) return 'Inbunden';
  if (s.includes('häftad') || s.includes('paperback') || s.includes('softcover')) return 'Häftad';
  if (s.includes('danskt band') || s.includes('flexband')) return 'Danskt band';
  if (s.includes('kartonnage')) return 'Kartonnage';
  if (s.includes('e-bok') || s.includes('ebook') || s.includes('e-book') || s.includes('kindle') || s.includes('epub')) return 'E-bok';
  if (s.includes('ljudbok') || s.includes('audiobook') || s.includes('mp3') || s.includes('cd')) return 'Ljudbok';
  return '';
}

export function inferGenre(rawSubjects: unknown): string {
  const list = toStringArray(rawSubjects);
  if (list.length === 0) return '';
  const hay = list.join(' ').toLowerCase();
  if (/science fiction|sci-fi|scifi|cyberpunk|dystop|space opera|rymd/.test(hay)) return 'Sci-Fi';
  if (/fantasy|magic|dragons|trollkarl|magi/.test(hay)) return 'Fantasy';
  if (/juvenile|children|barnbok|barn och ungdom|picture book|bilderbok|middle grade|sagor|fairy tale/.test(hay)) return 'Barnbok';
  if (/young adult|ungdom|\bya\b/.test(hay)) return 'Ungdom';
  if (/horror|skräck|ghost|supernatural|gothic/.test(hay)) return 'Skräck';
  if (/crime|thriller|mystery|detective|deckare|kriminal|suspense|noir|spänning/.test(hay)) return 'Deckare & Thriller';
  if (/adventure|äventyr|action/.test(hay)) return 'Äventyr';
  if (/romance|romantik|love stor|kärlek/.test(hay)) return 'Romantik';
  if (/biography|biografi|autobiography|memoir|memoarer/.test(hay)) return 'Biografi';
  if (/poetry|poesi|dikter|verse|lyrik/.test(hay)) return 'Poesi';
  if (/comics|graphic novel|seriealbum|manga/.test(hay)) return 'Seriealbum';
  if (/historical fiction|historisk/.test(hay)) return 'Historisk';
  if (/classic|klassiker/.test(hay)) return 'Klassiker';
  if (
    /non-fiction|nonfiction|facklitteratur|science|astronomy|physics|biology|essays|history|philosophy|psychology|economics|cooking|travel|technology|vetenskap|historia|filosofi|psykologi|kokbok|ekonomi|samhälle|biologi|fysik|astronomi/.test(
      hay
    )
  ) {
    return 'Facklitteratur';
  }
  if (/fiction|skönlitteratur|novel|roman|noveller/.test(hay)) return 'Skönlitteratur';
  return '';
}

function genreSpecificity(genre: string): number {
  if (!genre) return 0;
  if (genre === 'Skönlitteratur' || genre === 'Övrigt') return 1;
  if (genre === 'Facklitteratur' || genre === 'Klassiker') return 2;
  return 3;
}

function applyBestGenre(editions: LookupEdition[], fallbackGenre = ''): LookupEdition[] {
  let best = fallbackGenre;
  for (const ed of editions) {
    if (genreSpecificity(ed.genre) > genreSpecificity(best)) {
      best = ed.genre;
    }
  }
  if (!best) return editions;
  return editions.map((ed) => (ed.genre ? ed : { ...ed, genre: best }));
}

function cleanLibrisAuthor(raw: string): string {
  // Libris often returns "Lindgren, Astrid, 1907-2002"
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const filtered = parts.filter((p) => !/^\d{4}-(\d{4})?$/.test(p) && !/^f\.\s*\d{4}/.test(p));
    if (filtered.length >= 2) {
      return `${filtered[1]} ${filtered[0]}`.trim();
    }
    return filtered[0] ?? raw.trim();
  }
  return raw.trim();
}

function upgradeGoogleCoverUrl(raw?: string): string | null {
  if (!raw) return null;
  let url = raw.replace(/^http:\/\//i, 'https://');
  url = url.replace('&edge=curl', '');
  url = url.replace(/zoom=\d+/, 'zoom=2');
  return url;
}

interface LibrisXsearchResponse {
  xsearch?: {
    list?: Array<{
      title?: string;
      creator?: string | string[];
      isbn?: string | string[];
      publisher?: string | string[];
      date?: string | string[];
      language?: string | string[];
      subject?: string | string[];
      type?: string;
      free?: boolean;
      relation?: string;
      identifier?: string;
    }>;
  };
}

function mapLibrisItem(item: NonNullable<NonNullable<LibrisXsearchResponse['xsearch']>['list']>[number]): LookupEdition | null {
  const title = (item.title ?? '').trim().replace(/\s*\/\s*$/, '');
  if (!title) return null;

  const rawAuthors = toStringArray(item.creator).map(cleanLibrisAuthor).filter(Boolean);
  const rawIsbns = toStringArray(item.isbn);
  let isbn13 = '';
  let isbn10 = '';
  for (const raw of rawIsbns) {
    const pair = normalizeIsbnPair(raw);
    if (pair.isbn13 && !isbn13) isbn13 = pair.isbn13;
    if (pair.isbn10 && !isbn10) isbn10 = pair.isbn10;
  }

  const publisher = toStringArray(item.publisher)[0] ?? '';
  const publishYear = extractYear(toStringArray(item.date)[0] ?? item.date);
  const language = normalizeLanguage(item.language);
  const format = normalizeFormat(item.type);

  return {
    source: 'libris',
    workKey: buildWorkKey(title, rawAuthors),
    openlibraryEditionKey: '',
    title,
    subtitle: '',
    authors: rawAuthors,
    genre: inferGenre(item.subject),
    isbn13,
    isbn10,
    editionLabel: '',
    format,
    publisher,
    publishYear,
    publishPlace: '',
    language,
    pages: null,
    translator: '',
    illustrator: '',
    coverUrl: null,
  };
}

interface OpenLibraryEdition {
  key?: string;
  title?: string;
  subtitle?: string;
  authors?: Array<{ key?: string; name?: string }>;
  works?: Array<{ key?: string }>;
  isbn_13?: string[];
  isbn_10?: string[];
  edition_name?: string;
  physical_format?: string;
  publishers?: string[];
  publish_date?: string;
  publish_places?: string[];
  languages?: Array<{ key?: string }>;
  number_of_pages?: number;
  subjects?: string[];
  covers?: number[];
  by_statement?: string;
}

interface OpenLibraryWork {
  key?: string;
  title?: string;
  subjects?: string[];
  authors?: Array<{ author?: { key?: string } }>;
}

interface OpenLibrarySearchDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  edition_count?: number;
  isbn?: string[];
  language?: string[];
}

interface GoogleBooksResponse {
  items?: Array<{
    id?: string;
    volumeInfo?: {
      title?: string;
      subtitle?: string;
      authors?: string[];
      publisher?: string;
      publishedDate?: string;
      pageCount?: number;
      language?: string;
      categories?: string[];
      industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
      imageLinks?: {
        thumbnail?: string;
        smallThumbnail?: string;
        medium?: string;
        large?: string;
      };
    };
  }>;
}

function mapGoogleItem(item: NonNullable<GoogleBooksResponse['items']>[number]): LookupEdition | null {
  const v = item.volumeInfo;
  if (!v?.title) return null;

  let isbn13 = '';
  let isbn10 = '';
  for (const idObj of v.industryIdentifiers ?? []) {
    if (!idObj.identifier) continue;
    const pair = normalizeIsbnPair(idObj.identifier);
    if (pair.isbn13 && !isbn13) isbn13 = pair.isbn13;
    if (pair.isbn10 && !isbn10) isbn10 = pair.isbn10;
  }

  const authors = v.authors ?? [];
  const rawCover =
    v.imageLinks?.large ??
    v.imageLinks?.medium ??
    v.imageLinks?.thumbnail ??
    v.imageLinks?.smallThumbnail;

  return {
    source: 'google',
    workKey: buildWorkKey(v.title, authors),
    openlibraryEditionKey: '',
    title: v.title.trim(),
    subtitle: (v.subtitle ?? '').trim(),
    authors,
    genre: inferGenre(v.categories),
    isbn13,
    isbn10,
    editionLabel: '',
    format: '',
    publisher: (v.publisher ?? '').trim(),
    publishYear: extractYear(v.publishedDate),
    publishPlace: '',
    language: normalizeLanguage(v.language),
    pages: extractPages(v.pageCount),
    translator: '',
    illustrator: '',
    coverUrl: upgradeGoogleCoverUrl(rawCover),
  };
}

function mapOpenLibraryEdition(
  ed: OpenLibraryEdition,
  fallbackAuthors: string[] = [],
  fallbackWorkKey = '',
  fallbackSubjects: string[] = []
): LookupEdition | null {
  const title = (ed.title ?? '').trim();
  if (!title) return null;

  const isbn13Raw = ed.isbn_13?.[0] ?? '';
  const isbn10Raw = ed.isbn_10?.[0] ?? '';
  const pair = normalizeIsbnPair(undefined, isbn13Raw, isbn10Raw);

  const olWorkRaw = ed.works?.[0]?.key ?? '';
  const workKey = fallbackWorkKey || normalizeWorkKey(olWorkRaw) || buildWorkKey(title, fallbackAuthors);

  const edKeyMatch = (ed.key ?? '').match(/\/books\/(OL\d+M)/i);
  const openlibraryEditionKey = edKeyMatch ? edKeyMatch[1].toUpperCase() : '';

  const coverId = ed.covers?.find((c) => typeof c === 'number' && c > 0);
  const coverUrl = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : null;

  const authors =
    ed.authors?.map((a) => a.name).filter((n): n is string => Boolean(n && n.trim())) ?? [];
  const finalAuthors = authors.length > 0 ? authors : fallbackAuthors;

  return {
    source: 'openlibrary',
    workKey,
    openlibraryEditionKey,
    title,
    subtitle: (ed.subtitle ?? '').trim(),
    authors: finalAuthors,
    genre: inferGenre(ed.subjects) || inferGenre(fallbackSubjects),
    isbn13: pair.isbn13,
    isbn10: pair.isbn10,
    editionLabel: (ed.edition_name ?? '').trim(),
    format: normalizeFormat(ed.physical_format),
    publisher: (ed.publishers?.[0] ?? '').trim(),
    publishYear: extractYear(ed.publish_date),
    publishPlace: (ed.publish_places?.[0] ?? '').trim(),
    language: normalizeLanguage(ed.languages?.[0]?.key),
    pages: extractPages(ed.number_of_pages),
    translator: '',
    illustrator: '',
    coverUrl,
  };
}

function editionCompletenessScore(ed: LookupEdition): number {
  let score = 0;
  if (ed.coverUrl) score += 4;
  if (ed.isbn13) score += 3;
  if (ed.publisher) score += 2;
  if (ed.publishYear) score += 2;
  if (ed.format) score += 2;
  if (ed.editionLabel) score += 2;
  if (ed.pages) score += 1;
  if (ed.language) score += 1;
  if (ed.authors.length > 0) score += 2;
  return score;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function queryMatchScore(query: string, title: string, authors: string[]): number {
  const qNorm = normalizeForMatch(query);
  const tNorm = normalizeForMatch(title);
  if (!qNorm || !tNorm) return 0;

  if (tNorm === qNorm) return 4;

  const aNorm = normalizeForMatch(authors.join(' '));
  const combined = `${tNorm} ${aNorm}`.trim();
  const qTokens = qNorm.split(' ').filter(Boolean);
  const tTokens = new Set(tNorm.split(' ').filter(Boolean));
  const aTokens = new Set(aNorm.split(' ').filter(Boolean));

  // If stripping matched author tokens from query equals the title exactly
  const remainingTitleQuery = qTokens.filter((tok) => !aTokens.has(tok)).join(' ');
  if (remainingTitleQuery && remainingTitleQuery === tNorm) return 4;

  const allInCombined = qTokens.every((tok) => tTokens.has(tok) || aTokens.has(tok));
  if (tNorm.startsWith(qNorm) || allInCombined) return 3;

  const matchedCount = qTokens.filter((tok) => combined.includes(tok)).length;
  if (matchedCount >= Math.ceil(qTokens.length / 2)) return 2;
  if (matchedCount > 0) return 1;
  return 0;
}

function editionTitleMatchRank(edTitle: string, targetTitle?: string): number {
  if (!targetTitle) return 0;
  const targetSlug = normalizeForMatch(targetTitle);
  const edSlug = normalizeForMatch(edTitle);
  if (!targetSlug || !edSlug) return 0;

  const noiseRe = /\b(summary|study guide|analysis|workbook|companion|cliffnotes|sparknotes)\b/;
  const isNoise = noiseRe.test(edSlug) && !noiseRe.test(targetSlug);

  if (edSlug === targetSlug) return 0;
  if (!isNoise && edSlug.startsWith(targetSlug)) return 1;
  if (!isNoise && edSlug.includes(targetSlug)) return 2;
  return 3;
}

export function deduplicateEditions(editions: LookupEdition[], targetTitle?: string): LookupEdition[] {
  const byKey = new Map<string, LookupEdition>();

  for (const ed of editions) {
    const key = ed.isbn13
      ? `isbn:${ed.isbn13}`
      : ed.openlibraryEditionKey
        ? `ol:${ed.openlibraryEditionKey}`
        : `meta:${ed.title.toLowerCase()}|${ed.publisher.toLowerCase()}|${ed.publishYear ?? ''}|${ed.format.toLowerCase()}`;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...ed });
      continue;
    }

    // Merge richer fields from duplicate sources
    if (!existing.coverUrl && ed.coverUrl) existing.coverUrl = ed.coverUrl;
    if (!existing.subtitle && ed.subtitle) existing.subtitle = ed.subtitle;
    if (existing.authors.length === 0 && ed.authors.length > 0) existing.authors = ed.authors;
    if (genreSpecificity(ed.genre) > genreSpecificity(existing.genre)) {
      existing.genre = ed.genre;
    }
    if (!existing.isbn13 && ed.isbn13) existing.isbn13 = ed.isbn13;
    if (!existing.isbn10 && ed.isbn10) existing.isbn10 = ed.isbn10;
    if (!existing.editionLabel && ed.editionLabel) existing.editionLabel = ed.editionLabel;
    if (!existing.format && ed.format) existing.format = ed.format;
    if (!existing.publisher && ed.publisher) existing.publisher = ed.publisher;
    if (!existing.publishYear && ed.publishYear) existing.publishYear = ed.publishYear;
    if (!existing.publishPlace && ed.publishPlace) existing.publishPlace = ed.publishPlace;
    if (!existing.language && ed.language) existing.language = ed.language;
    if (!existing.pages && ed.pages) existing.pages = ed.pages;
    if (!existing.openlibraryEditionKey && ed.openlibraryEditionKey) {
      existing.openlibraryEditionKey = ed.openlibraryEditionKey;
    }
    if (existing.workKey.startsWith('local:') && ed.workKey.startsWith('ol:')) {
      existing.workKey = ed.workKey;
    }
    if (existing.source !== 'libris' && ed.source === 'libris') {
      existing.source = 'libris';
    }
  }

  return [...byKey.values()].sort((a, b) => {
    // 1. Closest title match first
    // 2. English first, then Swedish, then other, then unknown
    // 3. Most recent edition year first
    // 4. Metadata completeness as tie-breaker
    const langRank = (lang: string) => (lang === 'Engelska' ? 0 : lang === 'Svenska' ? 1 : lang ? 2 : 3);
    return (
      editionTitleMatchRank(a.title, targetTitle) - editionTitleMatchRank(b.title, targetTitle) ||
      langRank(a.language) - langRank(b.language) ||
      (b.publishYear ?? 0) - (a.publishYear ?? 0) ||
      editionCompletenessScore(b) - editionCompletenessScore(a)
    );
  });
}

async function fetchOpenLibraryAuthors(authorKeys: string[]): Promise<string[]> {
  const names: string[] = [];
  for (const key of authorKeys.slice(0, 4)) {
    const cleanKey = key.startsWith('/authors/') ? key : `/authors/${key}`;
    const data = await fetchJson<{ name?: string }>(`https://openlibrary.org${cleanKey}.json`);
    if (data?.name) names.push(data.name.trim());
  }
  return names;
}

export async function lookupByIsbn(rawIsbn: string): Promise<{
  isbn13: string;
  isbn10: string;
  editions: LookupEdition[];
}> {
  const cleaned = cleanIsbn(rawIsbn);
  const { isbn13, isbn10 } = normalizeIsbnPair(cleaned);
  const target = isbn13 || isbn10 || cleaned;
  if (!target) return { isbn13: '', isbn10: '', editions: [] };

  const [librisRes, olRes, googleRes] = await Promise.all([
    fetchJson<LibrisXsearchResponse>(
      `https://libris.kb.se/xsearch?query=NUMM:${encodeURIComponent(target)}&format=json&n=10`
    ),
    fetchJson<OpenLibraryEdition>(`https://openlibrary.org/isbn/${encodeURIComponent(target)}.json`),
    fetchJson<GoogleBooksResponse>(
      `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(target)}&maxResults=8`
    ),
  ]);

  const editions: LookupEdition[] = [];

  for (const item of librisRes?.xsearch?.list ?? []) {
    const mapped = mapLibrisItem(item);
    if (mapped) {
      if (!mapped.isbn13 && isbn13) mapped.isbn13 = isbn13;
      if (!mapped.isbn10 && isbn10) mapped.isbn10 = isbn10;
      editions.push(mapped);
    }
  }

  if (olRes) {
    let authors: string[] = [];
    let workSubjects: string[] = [];
    const authorKeys = (olRes.authors ?? [])
      .map((a) => a.key)
      .filter((k): k is string => Boolean(k));
    if (authorKeys.length > 0) {
      authors = await fetchOpenLibraryAuthors(authorKeys);
    }
    if (olRes.works?.[0]?.key && (authors.length === 0 || !olRes.subjects?.length)) {
      const work = await fetchJson<OpenLibraryWork>(
        `https://openlibrary.org${olRes.works[0].key}.json`
      );
      if (work?.subjects?.length) workSubjects = work.subjects;
      if (authors.length === 0) {
        const wKeys = (work?.authors ?? [])
          .map((a) => a.author?.key)
          .filter((k): k is string => Boolean(k));
        if (wKeys.length > 0) authors = await fetchOpenLibraryAuthors(wKeys);
      }
    }
    const mapped = mapOpenLibraryEdition(olRes, authors, '', workSubjects);
    if (mapped) editions.push(mapped);
  }

  for (const item of googleRes?.items ?? []) {
    const mapped = mapGoogleItem(item);
    if (mapped) editions.push(mapped);
  }

  // Fallback: if Libris returned nothing for isbn13, try isbn10
  if (editions.length === 0 && isbn10 && isbn10 !== target) {
    const libris10 = await fetchJson<LibrisXsearchResponse>(
      `https://libris.kb.se/xsearch?query=NUMM:${encodeURIComponent(isbn10)}&format=json&n=5`
    );
    for (const item of libris10?.xsearch?.list ?? []) {
      const mapped = mapLibrisItem(item);
      if (mapped) editions.push(mapped);
    }
  }

  return {
    isbn13,
    isbn10,
    editions: applyBestGenre(deduplicateEditions(editions)),
  };
}

export async function searchWorks(query: string): Promise<LookupWork[]> {
  const q = query.trim();
  if (!q) return [];

  const [olRes, librisRes, googleRes] = await Promise.all([
    fetchJson<{ docs?: OpenLibrarySearchDoc[] }>(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=12`
    ),
    fetchJson<LibrisXsearchResponse>(
      `https://libris.kb.se/xsearch?query=${encodeURIComponent(q)}&format=json&n=15`
    ),
    fetchJson<GoogleBooksResponse>(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=12`
    ),
  ]);

  const byKey = new Map<string, LookupWork & { isEnglish: boolean }>();

  function upsert(
    work: Omit<LookupWork, 'sources'>,
    source: 'libris' | 'openlibrary' | 'google',
    isEnglish: boolean
  ): void {
    const titleSlug = normalizeForMatch(work.title);
    const authorSlug = normalizeForMatch(work.authors[0] ?? '');
    const dedupeKey = `${titleSlug}::${authorSlug}`;
    if (!titleSlug) return;

    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, { ...work, sources: [source], isEnglish });
      return;
    }

    if (!existing.sources.includes(source)) existing.sources.push(source);
    if (isEnglish) existing.isEnglish = true;
    if (!existing.coverUrl && work.coverUrl) existing.coverUrl = work.coverUrl;
    if (existing.workKey.startsWith('local:') && work.workKey.startsWith('ol:')) {
      existing.workKey = work.workKey;
    }
    if (!existing.firstPublishYear && work.firstPublishYear) {
      existing.firstPublishYear = work.firstPublishYear;
    } else if (
      existing.firstPublishYear &&
      work.firstPublishYear &&
      work.firstPublishYear < existing.firstPublishYear
    ) {
      existing.firstPublishYear = work.firstPublishYear;
    }
    if (!existing.sampleIsbn && work.sampleIsbn) existing.sampleIsbn = work.sampleIsbn;
    existing.editionCount = Math.max(existing.editionCount, work.editionCount);
  }

  for (const doc of olRes?.docs ?? []) {
    const title = (doc.title ?? '').trim();
    if (!title) continue;
    const authors = (doc.author_name ?? []).slice(0, 4);
    const workKey = normalizeWorkKey(doc.key) || buildWorkKey(title, authors);
    const coverUrl = doc.cover_i
      ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
      : null;
    const docIsEnglish = (doc.language ?? []).some((l) => l.toLowerCase() === 'eng' || l.toLowerCase() === 'en');
    upsert(
      {
        workKey,
        title,
        authors,
        firstPublishYear: doc.first_publish_year ?? null,
        coverUrl,
        editionCount: doc.edition_count ?? 1,
        sampleIsbn: doc.isbn?.[0] ?? '',
      },
      'openlibrary',
      docIsEnglish
    );
  }

  for (const item of librisRes?.xsearch?.list ?? []) {
    const ed = mapLibrisItem(item);
    if (!ed) continue;
    upsert(
      {
        workKey: ed.workKey,
        title: ed.title,
        authors: ed.authors,
        firstPublishYear: ed.publishYear,
        coverUrl: null,
        editionCount: 1,
        sampleIsbn: ed.isbn13 || ed.isbn10,
      },
      'libris',
      ed.language === 'Engelska'
    );
  }

  for (const item of googleRes?.items ?? []) {
    const ed = mapGoogleItem(item);
    if (!ed) continue;
    upsert(
      {
        workKey: ed.workKey,
        title: ed.title,
        authors: ed.authors,
        firstPublishYear: ed.publishYear,
        coverUrl: ed.coverUrl,
        editionCount: 1,
        sampleIsbn: ed.isbn13 || ed.isbn10,
      },
      'google',
      ed.language === 'Engelska'
    );
  }

  return [...byKey.values()]
    .sort((a, b) => {
      const aMatch = queryMatchScore(q, a.title, a.authors);
      const bMatch = queryMatchScore(q, b.title, b.authors);
      return (
        bMatch - aMatch ||
        Number(b.isEnglish) - Number(a.isEnglish) ||
        b.sources.length - a.sources.length ||
        b.editionCount - a.editionCount
      );
    })
    .slice(0, 18)
    .map(({ isEnglish: _isEnglish, ...work }) => work);
}

export async function lookupEditions(params: {
  workKey?: string;
  title?: string;
  author?: string;
}): Promise<LookupEdition[]> {
  const normalizedWorkKey = normalizeWorkKey(params.workKey);
  const title = (params.title ?? '').trim();
  const author = (params.author ?? '').trim();

  const tasks: Array<Promise<LookupEdition[]>> = [];

  let workGenre = '';
  if (normalizedWorkKey.startsWith('ol:OL')) {
    const olId = normalizedWorkKey.slice(3);
    tasks.push(
      (async () => {
        const [data, workData] = await Promise.all([
          fetchJson<{ entries?: OpenLibraryEdition[] }>(
            `https://openlibrary.org/works/${encodeURIComponent(olId)}/editions.json?limit=40`
          ),
          fetchJson<OpenLibraryWork>(
            `https://openlibrary.org/works/${encodeURIComponent(olId)}.json`
          ),
        ]);
        const workSubjects = workData?.subjects ?? [];
        const inferred = inferGenre(workSubjects);
        if (inferred) workGenre = inferred;
        const fallbackAuthors = author ? [author] : [];
        return (data?.entries ?? [])
          .map((e) => mapOpenLibraryEdition(e, fallbackAuthors, normalizedWorkKey, workSubjects))
          .filter((e): e is LookupEdition => e !== null);
      })()
    );
  }

  const textQuery = [title, author].filter(Boolean).join(' ').trim();
  if (textQuery) {
    tasks.push(
      (async () => {
        const librisRes = await fetchJson<LibrisXsearchResponse>(
          `https://libris.kb.se/xsearch?query=${encodeURIComponent(textQuery)}&format=json&n=20`
        );
        return (librisRes?.xsearch?.list ?? [])
          .map(mapLibrisItem)
          .filter((e): e is LookupEdition => e !== null)
          .map((e) => (normalizedWorkKey ? { ...e, workKey: normalizedWorkKey } : e));
      })()
    );

    const gQuery = [
      title ? `intitle:${title}` : '',
      author ? `inauthor:${author}` : '',
    ]
      .filter(Boolean)
      .join('+');
    tasks.push(
      (async () => {
        const googleRes = await fetchJson<GoogleBooksResponse>(
          `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(gQuery || textQuery)}&maxResults=15`
        );
        return (googleRes?.items ?? [])
          .map(mapGoogleItem)
          .filter((e): e is LookupEdition => e !== null)
          .map((e) => (normalizedWorkKey ? { ...e, workKey: normalizedWorkKey } : e));
      })()
    );
  }

  if (tasks.length === 0) return [];

  const results = await Promise.all(tasks);
  return applyBestGenre(deduplicateEditions(results.flat(), title), workGenre).slice(0, 50);
}
