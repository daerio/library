import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type { BookDTO } from '../types.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { buildWorkKey, normalizeIsbnPair } from '../utils/isbn.js';
import {
  ALLOWED_UPLOAD_FILENAME_RE,
  deleteCoverFile,
  downloadExternalCover,
  mimeForFilename,
  saveCoverBuffer,
} from '../utils/covers.js';
import { isEnglish, tr } from '../utils/i18n.js';

interface BookRow {
  id: string;
  user_id: string;
  work_key: string;
  title: string;
  subtitle: string;
  authors: string;
  authors_text: string;
  genre: string;
  isbn13: string;
  isbn10: string;
  edition_label: string;
  format: string;
  publisher: string;
  publish_year: number | null;
  publish_place: string;
  language: string;
  pages: number | null;
  translator: string;
  illustrator: string;
  openlibrary_edition_key: string;
  condition: string;
  shelf_location: string;
  read_status: 'unread' | 'reading' | 'read';
  rating: number | null;
  tags: string;
  tags_text: string;
  notes: string;
  acquired_date: string;
  cover_image: string;
  created_at: string;
  updated_at: string;
}

const optionalNullableInt = (min: number, max: number) =>
  z
    .union([z.number().int().min(min).max(max), z.string(), z.null(), z.undefined()])
    .transform((val) => {
      if (val === null || val === undefined || val === '') return null;
      const num = typeof val === 'number' ? val : Number(String(val).trim());
      if (!Number.isFinite(num) || !Number.isInteger(num) || num < min || num > max) {
        return null;
      }
      return num;
    });

const stringListSchema = z
  .union([z.array(z.string()), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (!val) return [] as string[];
    const list = Array.isArray(val) ? val : val.split(',');
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of list) {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        out.push(trimmed.slice(0, 120));
      }
    }
    return out;
  });

const bookPayloadSchema = z.object({
  title: z.string().trim().min(1, 'Ange en titel.').max(300),
  subtitle: z.string().trim().max(300).optional().default(''),
  authors: stringListSchema.optional().default([]),
  genre: z.string().trim().max(80).optional().default(''),
  isbn: z.string().trim().max(40).optional().default(''),
  isbn13: z.string().trim().max(40).optional().default(''),
  isbn10: z.string().trim().max(40).optional().default(''),
  workKey: z.string().trim().max(200).optional().default(''),
  editionLabel: z.string().trim().max(160).optional().default(''),
  format: z.string().trim().max(80).optional().default(''),
  publisher: z.string().trim().max(160).optional().default(''),
  publishYear: optionalNullableInt(1000, 2100),
  publishPlace: z.string().trim().max(120).optional().default(''),
  language: z.string().trim().max(60).optional().default(''),
  pages: optionalNullableInt(1, 30000),
  translator: z.string().trim().max(200).optional().default(''),
  illustrator: z.string().trim().max(200).optional().default(''),
  openlibraryEditionKey: z.string().trim().max(100).optional().default(''),
  condition: z.string().trim().max(60).optional().default(''),
  shelfLocation: z.string().trim().max(120).optional().default(''),
  readStatus: z.enum(['unread', 'reading', 'read']).optional().default('unread'),
  rating: optionalNullableInt(1, 5),
  tags: stringListSchema.optional().default([]),
  notes: z.string().trim().max(5000).optional().default(''),
  acquiredDate: z.string().trim().max(30).optional().default(''),
  coverUrl: z.string().trim().max(1000).optional().nullable(),
});

function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function mapBookRow(row: BookRow, siblingEditionCount = 0, basePath = ''): BookDTO {
  const coverImage = row.cover_image && ALLOWED_UPLOAD_FILENAME_RE.test(row.cover_image)
    ? row.cover_image
    : '';
  return {
    id: row.id,
    userId: row.user_id,
    workKey: row.work_key,
    title: row.title,
    subtitle: row.subtitle,
    authors: parseJsonStringArray(row.authors),
    genre: row.genre ?? '',
    isbn13: row.isbn13,
    isbn10: row.isbn10,
    editionLabel: row.edition_label,
    format: row.format,
    publisher: row.publisher,
    publishYear: row.publish_year,
    publishPlace: row.publish_place,
    language: row.language,
    pages: row.pages,
    translator: row.translator,
    illustrator: row.illustrator,
    openlibraryEditionKey: row.openlibrary_edition_key,
    condition: row.condition,
    shelfLocation: row.shelf_location,
    readStatus: row.read_status,
    rating: row.rating,
    tags: parseJsonStringArray(row.tags),
    notes: row.notes,
    acquiredDate: row.acquired_date,
    coverImage,
    coverUrl: coverImage ? `${basePath}/api/uploads/${coverImage}` : null,
    siblingEditionCount,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function csvEscape(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function queryParam(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  return '';
}

function sortCountedMap(map: Map<string, number>): string[] {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'))
    .map(([key]) => key);
}

export function createBooksRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config);
  const toBookDto = (row: BookRow, siblingEditionCount = 0) =>
    mapBookRow(row, siblingEditionCount, config.basePath);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  function getWorkCountMap(userId: string): Map<string, number> {
    const rows = db
      .prepare('SELECT work_key, COUNT(*) as cnt FROM books WHERE user_id = ? GROUP BY work_key')
      .all(userId) as Array<{ work_key: string; cnt: number }>;
    const map = new Map<string, number>();
    for (const r of rows) {
      map.set(r.work_key, Number(r.cnt));
    }
    return map;
  }

  function getBookRowForUser(bookId: string, userId: string): BookRow | undefined {
    return db
      .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
      .get(bookId, userId) as BookRow | undefined;
  }

  router.use(requireAuth);

  router.get('/', (req, res) => {
    const userId = req.user!.id;
    const allRows = db.prepare('SELECT * FROM books WHERE user_id = ?').all(userId) as unknown as BookRow[];

    const workCounts = new Map<string, number>();
    const genreCounts = new Map<string, number>();
    const formatCounts = new Map<string, number>();
    const languageCounts = new Map<string, number>();
    const conditionCounts = new Map<string, number>();
    const shelfCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();
    const publisherCounts = new Map<string, number>();

    let readCount = 0;
    let readingCount = 0;
    let unreadCount = 0;

    for (const row of allRows) {
      workCounts.set(row.work_key, (workCounts.get(row.work_key) ?? 0) + 1);
      if (row.genre) genreCounts.set(row.genre, (genreCounts.get(row.genre) ?? 0) + 1);
      if (row.format) formatCounts.set(row.format, (formatCounts.get(row.format) ?? 0) + 1);
      if (row.language) languageCounts.set(row.language, (languageCounts.get(row.language) ?? 0) + 1);
      if (row.condition) conditionCounts.set(row.condition, (conditionCounts.get(row.condition) ?? 0) + 1);
      if (row.shelf_location) shelfCounts.set(row.shelf_location, (shelfCounts.get(row.shelf_location) ?? 0) + 1);
      if (row.publisher) publisherCounts.set(row.publisher, (publisherCounts.get(row.publisher) ?? 0) + 1);
      for (const tag of parseJsonStringArray(row.tags)) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
      if (row.read_status === 'read') readCount++;
      else if (row.read_status === 'reading') readingCount++;
      else unreadCount++;
    }

    const multiEditionWorks = [...workCounts.values()].filter((cnt) => cnt > 1).length;

    const q = queryParam(req.query.q).toLowerCase();
    const genre = queryParam(req.query.genre).toLowerCase();
    const format = queryParam(req.query.format).toLowerCase();
    const readStatus = queryParam(req.query.readStatus).toLowerCase();
    const language = queryParam(req.query.language).toLowerCase();
    const condition = queryParam(req.query.condition).toLowerCase();
    const shelf = queryParam(req.query.shelf).toLowerCase();
    const tag = queryParam(req.query.tag).toLowerCase();
    const publisher = queryParam(req.query.publisher).toLowerCase();
    const yearFromRaw = queryParam(req.query.yearFrom);
    const yearToRaw = queryParam(req.query.yearTo);
    const yearFrom = yearFromRaw ? Number(yearFromRaw) : null;
    const yearTo = yearToRaw ? Number(yearToRaw) : null;
    const onlyMultiEdition = queryParam(req.query.onlyMultiEdition) === 'true';
    const sort = queryParam(req.query.sort) || 'created_desc';

    let books = allRows.map((row) =>
      toBookDto(row, Math.max(0, (workCounts.get(row.work_key) ?? 1) - 1))
    );

    if (q) {
      const qNoDash = q.replace(/[-\s]/g, '');
      books = books.filter((b) => {
        const hay = [
          b.title,
          b.subtitle,
          b.authors.join(' '),
          b.genre,
          b.isbn13,
          b.isbn10,
          b.publisher,
          b.editionLabel,
          b.format,
          b.shelfLocation,
          b.translator,
          b.illustrator,
          b.tags.join(' '),
          b.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (hay.includes(q)) return true;
        if (qNoDash.length >= 6 && (b.isbn13.toLowerCase().includes(qNoDash) || b.isbn10.toLowerCase().includes(qNoDash))) {
          return true;
        }
        return false;
      });
    }

    if (genre) books = books.filter((b) => b.genre.toLowerCase() === genre);
    if (format) books = books.filter((b) => b.format.toLowerCase() === format);
    if (readStatus && ['unread', 'reading', 'read'].includes(readStatus)) {
      books = books.filter((b) => b.readStatus === readStatus);
    }
    if (language) books = books.filter((b) => b.language.toLowerCase() === language);
    if (condition) books = books.filter((b) => b.condition.toLowerCase() === condition);
    if (shelf) books = books.filter((b) => b.shelfLocation.toLowerCase() === shelf);
    if (publisher) books = books.filter((b) => b.publisher.toLowerCase() === publisher);
    if (tag) books = books.filter((b) => b.tags.some((t) => t.toLowerCase() === tag));
    if (yearFrom !== null && Number.isFinite(yearFrom)) {
      books = books.filter((b) => b.publishYear !== null && b.publishYear >= yearFrom);
    }
    if (yearTo !== null && Number.isFinite(yearTo)) {
      books = books.filter((b) => b.publishYear !== null && b.publishYear <= yearTo);
    }
    if (onlyMultiEdition) {
      books = books.filter((b) => b.siblingEditionCount > 0);
    }

    const cmpStr = (a: string, b: string) => a.localeCompare(b, 'sv', { sensitivity: 'base' });
    const firstAuthor = (b: BookDTO) => b.authors[0] ?? '';

    books.sort((a, b) => {
      switch (sort) {
        case 'created_asc':
          return a.createdAt.localeCompare(b.createdAt);
        case 'title_asc':
          return cmpStr(a.title, b.title) || cmpStr(firstAuthor(a), firstAuthor(b));
        case 'title_desc':
          return cmpStr(b.title, a.title) || cmpStr(firstAuthor(b), firstAuthor(a));
        case 'author_asc':
          return cmpStr(firstAuthor(a) || 'zzzz', firstAuthor(b) || 'zzzz') || cmpStr(a.title, b.title);
        case 'author_desc':
          return cmpStr(firstAuthor(b), firstAuthor(a)) || cmpStr(a.title, b.title);
        case 'year_desc':
          return (b.publishYear ?? -Infinity) - (a.publishYear ?? -Infinity) || cmpStr(a.title, b.title);
        case 'year_asc':
          return (a.publishYear ?? Infinity) - (b.publishYear ?? Infinity) || cmpStr(a.title, b.title);
        case 'rating_desc':
          return (b.rating ?? -1) - (a.rating ?? -1) || cmpStr(a.title, b.title);
        case 'created_desc':
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });

    res.json({
      books,
      stats: {
        totalBooks: allRows.length,
        uniqueWorks: workCounts.size,
        multiEditionWorks,
        readCount,
        readingCount,
        unreadCount,
      },
      facets: {
        genres: sortCountedMap(genreCounts),
        formats: sortCountedMap(formatCounts),
        languages: sortCountedMap(languageCounts),
        conditions: sortCountedMap(conditionCounts),
        shelves: sortCountedMap(shelfCounts),
        tags: sortCountedMap(tagCounts),
        publishers: sortCountedMap(publisherCounts),
      },
    });
  });

  router.get('/export', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const userId = req.user!.id;
    const format = queryParam(req.query.format).toLowerCase() === 'csv' ? 'csv' : 'json';
    const rows = db
      .prepare('SELECT * FROM books WHERE user_id = ? ORDER BY title COLLATE NOCASE ASC, publish_year ASC')
      .all(userId) as unknown as BookRow[];

    const workCounts = getWorkCountMap(userId);
    const books = rows.map((row) =>
      toBookDto(row, Math.max(0, (workCounts.get(row.work_key) ?? 1) - 1))
    );

    const safeSlug = req.user!.username.replace(/[^a-zA-Z0-9_-]/g, '_');
    const english = isEnglish(req);

    if (format === 'csv') {
      const headers = english
        ? [
            'Title',
            'Subtitle',
            'Authors',
            'Genre',
            'ISBN-13',
            'ISBN-10',
            'Edition',
            'Format',
            'Publisher',
            'Publish Year',
            'Publish Place',
            'Language',
            'Pages',
            'Translator',
            'Illustrator',
            'Condition',
            'Shelf / Location',
            'Rating',
            'Tags',
            'Acquired Date',
            'Notes',
            'Added',
          ]
        : [
            'Titel',
            'Undertitel',
            'Författare',
            'Genre',
            'ISBN-13',
            'ISBN-10',
            'Upplaga',
            'Format',
            'Förlag',
            'Utgivningsår',
            'Utgivningsort',
            'Språk',
            'Sidor',
            'Översättare',
            'Illustratör',
            'Skick',
            'Hylla/Plats',
            'Betyg',
            'Taggar',
            'Inköpsdatum',
            'Anteckningar',
            'Tillagd',
          ];
      const lines = [headers.map(csvEscape).join(',')];
      for (const b of books) {
        lines.push(
          [
            b.title,
            b.subtitle,
            b.authors.join('; '),
            b.genre,
            b.isbn13,
            b.isbn10,
            b.editionLabel,
            b.format,
            b.publisher,
            b.publishYear,
            b.publishPlace,
            b.language,
            b.pages,
            b.translator,
            b.illustrator,
            b.condition,
            b.shelfLocation,
            b.rating,
            b.tags.join('; '),
            b.acquiredDate,
            b.notes,
            b.createdAt,
          ]
            .map(csvEscape)
            .join(',')
        );
      }
      const csvPrefix = english ? 'library' : 'bibliotek';
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${csvPrefix}-${safeSlug}.csv"`);
      // UTF-8 BOM for proper Swedish character handling in Excel
      res.send('\uFEFF' + lines.join('\r\n'));
      return;
    }

    const jsonPrefix = english ? 'library' : 'bibliotek';
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${jsonPrefix}-${safeSlug}.json"`);
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          libraryName: req.user!.libraryName,
          owner: req.user!.displayName,
          count: books.length,
          books,
        },
        null,
        2
      )
    );
  });

  router.get('/:id', (req, res) => {
    const row = getBookRowForUser(req.params.id, req.user!.id);
    if (!row) {
      res.status(404).json({ error: tr(req, 'Boken hittades inte.', 'Book not found.') });
      return;
    }

    const siblingRows = db
      .prepare(
        'SELECT * FROM books WHERE user_id = ? AND work_key = ? AND id != ? ORDER BY publish_year ASC, created_at ASC'
      )
      .all(req.user!.id, row.work_key, row.id) as unknown as BookRow[];

    const siblingCount = siblingRows.length;
    res.json({
      book: toBookDto(row, siblingCount),
      siblingEditions: siblingRows.map((s) => toBookDto(s, siblingCount)),
    });
  });

  router.post('/', async (req, res) => {
    const parsed = bookPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? tr(req, 'Ogiltiga bokuppgifter.', 'Invalid book data.') });
      return;
    }

    const d = parsed.data;
    const { isbn13, isbn10 } = normalizeIsbnPair(d.isbn, d.isbn13, d.isbn10);
    const workKey = buildWorkKey(d.title, d.authors, d.workKey);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    let coverImage = '';
    if (d.coverUrl) {
      const saved = await downloadExternalCover(config.uploadsDir, d.coverUrl);
      if (saved) coverImage = saved;
    }

    db.prepare(`
      INSERT INTO books (
        id, user_id, work_key, title, subtitle, authors, authors_text, genre,
        isbn13, isbn10, edition_label, format, publisher, publish_year, publish_place,
        language, pages, translator, illustrator, openlibrary_edition_key,
        condition, shelf_location, read_status, rating, tags, tags_text,
        notes, acquired_date, cover_image, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.id,
      workKey,
      d.title,
      d.subtitle,
      JSON.stringify(d.authors),
      d.authors.join(' '),
      d.genre,
      isbn13,
      isbn10,
      d.editionLabel,
      d.format,
      d.publisher,
      d.publishYear,
      d.publishPlace,
      d.language,
      d.pages,
      d.translator,
      d.illustrator,
      d.openlibraryEditionKey,
      d.condition,
      d.shelfLocation,
      d.readStatus,
      d.rating,
      JSON.stringify(d.tags),
      d.tags.join(' '),
      d.notes,
      d.acquiredDate,
      coverImage,
      now,
      now
    );

    const created = getBookRowForUser(id, req.user!.id)!;
    const workCount = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM books WHERE user_id = ? AND work_key = ?')
        .get(req.user!.id, workKey) as { cnt: number }
    ).cnt;

    res.status(201).json({ book: toBookDto(created, Math.max(0, Number(workCount) - 1)) });
  });

  router.put('/:id', async (req, res) => {
    const existing = getBookRowForUser(req.params.id, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: tr(req, 'Boken hittades inte.', 'Book not found.') });
      return;
    }

    const parsed = bookPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? tr(req, 'Ogiltiga bokuppgifter.', 'Invalid book data.') });
      return;
    }

    const d = parsed.data;
    const { isbn13, isbn10 } = normalizeIsbnPair(d.isbn, d.isbn13, d.isbn10);
    const workKey = buildWorkKey(d.title, d.authors, d.workKey || undefined);
    const now = new Date().toISOString();

    let coverImage = existing.cover_image;
    if (d.coverUrl) {
      const saved = await downloadExternalCover(config.uploadsDir, d.coverUrl);
      if (saved) {
        if (existing.cover_image) deleteCoverFile(config.uploadsDir, existing.cover_image);
        coverImage = saved;
      }
    }

    db.prepare(`
      UPDATE books SET
        work_key = ?,
        title = ?,
        subtitle = ?,
        authors = ?,
        authors_text = ?,
        genre = ?,
        isbn13 = ?,
        isbn10 = ?,
        edition_label = ?,
        format = ?,
        publisher = ?,
        publish_year = ?,
        publish_place = ?,
        language = ?,
        pages = ?,
        translator = ?,
        illustrator = ?,
        openlibrary_edition_key = ?,
        condition = ?,
        shelf_location = ?,
        read_status = ?,
        rating = ?,
        tags = ?,
        tags_text = ?,
        notes = ?,
        acquired_date = ?,
        cover_image = ?,
        updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      workKey,
      d.title,
      d.subtitle,
      JSON.stringify(d.authors),
      d.authors.join(' '),
      d.genre,
      isbn13,
      isbn10,
      d.editionLabel,
      d.format,
      d.publisher,
      d.publishYear,
      d.publishPlace,
      d.language,
      d.pages,
      d.translator,
      d.illustrator,
      d.openlibraryEditionKey,
      d.condition,
      d.shelfLocation,
      d.readStatus,
      d.rating,
      JSON.stringify(d.tags),
      d.tags.join(' '),
      d.notes,
      d.acquiredDate,
      coverImage,
      now,
      existing.id,
      req.user!.id
    );

    const updated = getBookRowForUser(existing.id, req.user!.id)!;
    const workCount = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM books WHERE user_id = ? AND work_key = ?')
        .get(req.user!.id, workKey) as { cnt: number }
    ).cnt;

    res.json({ book: toBookDto(updated, Math.max(0, Number(workCount) - 1)) });
  });

  router.delete('/:id', (req, res) => {
    const existing = getBookRowForUser(req.params.id, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: tr(req, 'Boken hittades inte.', 'Book not found.') });
      return;
    }

    db.prepare('DELETE FROM books WHERE id = ? AND user_id = ?').run(existing.id, req.user!.id);
    if (existing.cover_image) {
      deleteCoverFile(config.uploadsDir, existing.cover_image);
    }

    res.json({ ok: true });
  });

  router.post(
    '/:id/cover',
    (req: Request, res: Response, next: NextFunction) => {
      upload.single('cover')(req, res, (err: unknown) => {
        if (err) {
          if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({ error: tr(req, 'Bilden är för stor (max 10 MB).', 'Image is too large (max 10 MB).') });
            return;
          }
          res.status(400).json({ error: tr(req, 'Kunde inte ta emot bildfilen.', 'Could not process the image file.') });
          return;
        }
        next();
      });
    },
    (req: Request, res: Response) => {
      const existing = getBookRowForUser(req.params.id, req.user!.id);
      if (!existing) {
        res.status(404).json({ error: tr(req, 'Boken hittades inte.', 'Book not found.') });
        return;
      }

      if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
        res.status(400).json({ error: tr(req, 'Ingen bildfil skickades.', 'No image file was uploaded.') });
        return;
      }

      let filename: string;
      try {
        filename = saveCoverBuffer(config.uploadsDir, req.file.buffer);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        res.status(400).json({
          error: isEnglish(req)
            ? 'Invalid image file. Only JPEG, PNG, WebP, and GIF are supported.'
            : msg || 'Ogiltig bildfil.',
        });
        return;
      }

      const now = new Date().toISOString();
      db.prepare('UPDATE books SET cover_image = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
        filename,
        now,
        existing.id,
        req.user!.id
      );

      if (existing.cover_image) {
        deleteCoverFile(config.uploadsDir, existing.cover_image);
      }

      const updated = getBookRowForUser(existing.id, req.user!.id)!;
      const workCount = (
        db
          .prepare('SELECT COUNT(*) as cnt FROM books WHERE user_id = ? AND work_key = ?')
          .get(req.user!.id, updated.work_key) as { cnt: number }
      ).cnt;

      res.json({ book: toBookDto(updated, Math.max(0, Number(workCount) - 1)) });
    }
  );

  router.delete('/:id/cover', (req, res) => {
    const existing = getBookRowForUser(req.params.id, req.user!.id);
    if (!existing) {
      res.status(404).json({ error: tr(req, 'Boken hittades inte.', 'Book not found.') });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE books SET cover_image = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      '',
      now,
      existing.id,
      req.user!.id
    );

    if (existing.cover_image) {
      deleteCoverFile(config.uploadsDir, existing.cover_image);
    }

    const updated = getBookRowForUser(existing.id, req.user!.id)!;
    const workCount = (
      db
        .prepare('SELECT COUNT(*) as cnt FROM books WHERE user_id = ? AND work_key = ?')
        .get(req.user!.id, updated.work_key) as { cnt: number }
    ).cnt;

    res.json({ book: toBookDto(updated, Math.max(0, Number(workCount) - 1)) });
  });

  return router;
}

export function createUploadsRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config);

  router.get('/:filename', requireAuth, (req, res) => {
    const filename = req.params.filename;
    if (!ALLOWED_UPLOAD_FILENAME_RE.test(filename)) {
      res.status(404).json({ error: tr(req, 'Bilden hittades inte.', 'Image not found.') });
      return;
    }

    // Verify ownership: only serve images linked to a book belonging to the authenticated user
    const ownerRow = db
      .prepare('SELECT id FROM books WHERE user_id = ? AND cover_image = ? LIMIT 1')
      .get(req.user!.id, filename) as { id: string } | undefined;

    if (!ownerRow) {
      res.status(404).json({ error: tr(req, 'Bilden hittades inte.', 'Image not found.') });
      return;
    }

    const fullPath = path.join(config.uploadsDir, filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: tr(req, 'Bilden hittades inte.', 'Image not found.') });
      return;
    }

    res.setHeader('Content-Type', mimeForFilename(filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(fullPath);
  });

  return router;
}
