import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { createApp, type AppInstance } from '../app.js';
import {
  cleanIsbn,
  isValidIsbn10,
  isValidIsbn13,
  isbn10To13,
  isbn13To10,
  normalizeIsbnPair,
  buildWorkKey,
} from '../utils/isbn.js';
import { deduplicateEditions, inferGenre } from '../services/lookup.js';

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}

describe('ISBN utilities', () => {
  it('validates and converts ISBN-10 and ISBN-13 accurately', () => {
    assert.equal(cleanIsbn('978-91-1-308474-9'), '9789113084749');
    assert.equal(isValidIsbn13('9789113084749'), true);
    assert.equal(isValidIsbn13('9789113084740'), false);

    assert.equal(isValidIsbn10('0306406152'), true);
    assert.equal(isValidIsbn10('080442957X'), true);
    assert.equal(isValidIsbn10('0306406153'), false);

    assert.equal(isbn10To13('0306406152'), '9780306406157');
    assert.equal(isbn13To10('9780306406157'), '0306406152');

    const pair = normalizeIsbnPair('978-0-306-40615-7');
    assert.deepEqual(pair, { isbn13: '9780306406157', isbn10: '0306406152' });
  });

  it('builds consistent work keys across accented/cased titles', () => {
    const k1 = buildWorkKey('Röde Orm', ['Frans G. Bengtsson']);
    const k2 = buildWorkKey('rode orm!', ['frans g bengtsson']);
    assert.equal(k1, k2);
    assert.equal(buildWorkKey('Anything', [], '/works/OL12345W'), 'ol:OL12345W');
  });

  it('infers canonical genres from English and Swedish subjects', () => {
    assert.equal(inferGenre(['Science fiction', 'Space opera']), 'Sci-Fi');
    assert.equal(inferGenre(['Science', 'Astronomy', 'Essays']), 'Facklitteratur');
    assert.equal(inferGenre(['Juvenile fiction', 'Adventure']), 'Barnbok');
    assert.equal(inferGenre(['Deckare', 'Spänning']), 'Deckare & Thriller');
    assert.equal(inferGenre(['Äventyr', 'Roman']), 'Äventyr');
  });

  it('prioritizes matching titles, English editions, and newer publish years', () => {
    const base = {
      source: 'openlibrary' as const,
      workKey: 'ol:OL1W',
      openlibraryEditionKey: '',
      subtitle: '',
      authors: ['Alfred Bester'],
      genre: 'Sci-Fi',
      isbn10: '',
      editionLabel: '',
      format: 'Paperback',
      publisher: 'Vintage',
      publishPlace: '',
      pages: 250,
      translator: '',
      illustrator: '',
      coverUrl: null,
    };

    const sorted = deduplicateEditions(
      [
        { ...base, title: 'The Stars My Destination', language: 'Svenska', publishYear: 2024, isbn13: '9780000000001' },
        { ...base, title: 'The Stars My Destination', language: 'Engelska', publishYear: 1995, isbn13: '9780000000002' },
        { ...base, title: 'Study Guide: The Stars My Destination', language: 'Engelska', publishYear: 2025, isbn13: '9780000000003' },
        { ...base, title: 'The Stars My Destination', language: 'Engelska', publishYear: 2023, isbn13: '9780000000004' },
      ],
      'The Stars My Destination'
    );

    assert.deepEqual(
      sorted.map((e) => e.isbn13),
      ['9780000000004', '9780000000002', '9780000000001', '9780000000003']
    );
  });
});

describe('Library HTTP API', () => {
  let tmpDir: string;
  let instance: AppInstance;
  let server: http.Server;
  let baseUrl: string;

  let cookieA = '';
  let cookieB = '';
  let edition1Id = '';
  let edition2Id = '';
  let uploadedCoverUrl = '';
  let uploadedFilename = '';

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bokhyllan-test-'));
    instance = createApp({
      dataDir: tmpDir,
      nodeEnv: 'test',
      isProduction: false,
      registrationCode: 'SECRET-INVITE-42',
      sessionSecret: 'test-session-secret-0123456789abcdef',
    });

    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        assert(addr && typeof addr === 'object');
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('responds to /api/health and rejects unauthenticated /api/books', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const body = (await health.json()) as { ok: boolean };
    assert.equal(body.ok, true);

    const authCfg = await fetch(`${baseUrl}/api/auth/config`);
    assert.equal(authCfg.status, 200);
    const cfgBody = (await authCfg.json()) as { requiresInviteCode: boolean };
    assert.equal(cfgBody.requiresInviteCode, true);

    const unauth = await fetch(`${baseUrl}/api/books`);
    assert.equal(unauth.status, 401);
  });

  it('enforces invite code on registration and authenticates User A', async () => {
    const bad = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'anna',
        password: 'strongpassword1',
        displayName: 'Anna',
        inviteCode: 'WRONG',
      }),
    });
    assert.equal(bad.status, 403);

    const ok = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'anna',
        password: 'strongpassword1',
        displayName: 'Anna',
        libraryName: 'Annas bibliotek',
        inviteCode: 'SECRET-INVITE-42',
      }),
    });
    assert.equal(ok.status, 201);
    cookieA = extractCookie(ok);
    assert.ok(cookieA.startsWith('library_session='));

    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(me.status, 200);
    const meBody = (await me.json()) as { user: { libraryName: string; displayName: string } };
    assert.equal(meBody.user.libraryName, 'Annas bibliotek');

    const patch = await fetch(`${baseUrl}/api/auth/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        displayName: 'Anna Lind',
        libraryName: 'Annas boksamling',
        libraryDescription: 'Mina bästa böcker',
      }),
    });
    assert.equal(patch.status, 200);
    const patchBody = (await patch.json()) as { user: { libraryName: string } };
    assert.equal(patchBody.user.libraryName, 'Annas boksamling');

    // Login works too
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'anna', password: 'strongpassword1' }),
    });
    assert.equal(login.status, 200);
  });

  it('stores and links multiple distinct editions of the same book', async () => {
    const ed1Res = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Röde Orm',
        authors: ['Frans G. Bengtsson'],
        genre: 'Äventyr',
        isbn13: '9789113084749',
        editionLabel: 'Jubileumsutgåva',
        format: 'Inbunden',
        publisher: 'Norstedts',
        publishYear: 2018,
        language: 'Svenska',
        shelfLocation: 'Vardagsrum 1',
        readStatus: 'read',
        rating: 5,
        tags: ['klassiker', 'vikingar'],
      }),
    });
    assert.equal(ed1Res.status, 201);
    const ed1 = (await ed1Res.json()) as { book: { id: string; workKey: string } };
    edition1Id = ed1.book.id;

    const ed2Res = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Röde Orm',
        authors: ['Frans G. Bengtsson'],
        editionLabel: 'Pocketutgåva',
        format: 'Pocket',
        publisher: 'Pan Pocket',
        publishYear: 2004,
        language: 'Svenska',
        shelfLocation: 'Sommarstugan',
        readStatus: 'unread',
        rating: 4,
        tags: ['klassiker'],
      }),
    });
    assert.equal(ed2Res.status, 201);
    const ed2 = (await ed2Res.json()) as { book: { id: string; workKey: string; siblingEditionCount: number } };
    edition2Id = ed2.book.id;
    assert.equal(ed2.book.workKey, ed1.book.workKey);
    assert.equal(ed2.book.siblingEditionCount, 1);

    // Add a completely different book
    const otherRes = await fetch(`${baseUrl}/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({
        title: 'Aniara',
        authors: ['Harry Martinson'],
        format: 'Häftad',
        publishYear: 1956,
        language: 'Svenska',
        readStatus: 'reading',
        rating: 3,
      }),
    });
    assert.equal(otherRes.status, 201);

    // Detail endpoint lists sibling edition
    const detail = await fetch(`${baseUrl}/api/books/${edition1Id}`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(detail.status, 200);
    const detailBody = (await detail.json()) as {
      book: { id: string };
      siblingEditions: Array<{ id: string; format: string }>;
    };
    assert.equal(detailBody.siblingEditions.length, 1);
    assert.equal(detailBody.siblingEditions[0].id, edition2Id);
    assert.equal(detailBody.siblingEditions[0].format, 'Pocket');
  });

  it('supports search, filtering (including multi-edition), and sorting', async () => {
    const multi = await fetch(`${baseUrl}/api/books?onlyMultiEdition=true`, {
      headers: { Cookie: cookieA },
    });
    const multiBody = (await multi.json()) as {
      books: Array<{ title: string }>;
      stats: { totalBooks: number; uniqueWorks: number; multiEditionWorks: number };
    };
    assert.equal(multiBody.books.length, 2);
    assert.equal(multiBody.stats.totalBooks, 3);
    assert.equal(multiBody.stats.uniqueWorks, 2);
    assert.equal(multiBody.stats.multiEditionWorks, 1);

    const byGenre = await fetch(`${baseUrl}/api/books?genre=${encodeURIComponent('Äventyr')}`, {
      headers: { Cookie: cookieA },
    });
    const byGenreBody = (await byGenre.json()) as {
      books: Array<{ id: string }>;
      facets: { genres: string[] };
    };
    assert.equal(byGenreBody.books.length, 1);
    assert.equal(byGenreBody.books[0].id, edition1Id);
    assert.ok(byGenreBody.facets.genres.includes('Äventyr'));

    const search = await fetch(`${baseUrl}/api/books?q=Jubileumsutg`, {
      headers: { Cookie: cookieA },
    });
    const searchBody = (await search.json()) as { books: Array<{ id: string }> };
    assert.equal(searchBody.books.length, 1);
    assert.equal(searchBody.books[0].id, edition1Id);

    const filtered = await fetch(
      `${baseUrl}/api/books?format=Pocket&yearFrom=2000&yearTo=2010`,
      { headers: { Cookie: cookieA } }
    );
    const filteredBody = (await filtered.json()) as { books: Array<{ id: string }> };
    assert.equal(filteredBody.books.length, 1);
    assert.equal(filteredBody.books[0].id, edition2Id);

    const sortedTitle = await fetch(`${baseUrl}/api/books?sort=title_asc`, {
      headers: { Cookie: cookieA },
    });
    const sortedTitleBody = (await sortedTitle.json()) as { books: Array<{ title: string }> };
    assert.equal(sortedTitleBody.books[0].title, 'Aniara');

    const sortedYearDesc = await fetch(`${baseUrl}/api/books?sort=year_desc`, {
      headers: { Cookie: cookieA },
    });
    const sortedYearDescBody = (await sortedYearDesc.json()) as {
      books: Array<{ publishYear: number }>;
    };
    assert.equal(sortedYearDescBody.books[0].publishYear, 2018);

    const sortedRatingDesc = await fetch(`${baseUrl}/api/books?sort=rating_desc`, {
      headers: { Cookie: cookieA },
    });
    const sortedRatingDescBody = (await sortedRatingDesc.json()) as {
      books: Array<{ rating: number }>;
    };
    assert.equal(sortedRatingDescBody.books[0].rating, 5);
  });

  it('uploads valid PNG covers, rejects non-images, and isolates users completely', async () => {
    // Reject non-image payload
    const badForm = new FormData();
    badForm.append('cover', new Blob([Buffer.from('not an image at all')], { type: 'image/png' }), 'fake.png');
    const badUpload = await fetch(`${baseUrl}/api/books/${edition1Id}/cover`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: badForm,
    });
    assert.equal(badUpload.status, 400);

    // Upload valid PNG
    const goodForm = new FormData();
    goodForm.append('cover', new Blob([TINY_PNG], { type: 'image/png' }), 'cover.png');
    const goodUpload = await fetch(`${baseUrl}/api/books/${edition1Id}/cover`, {
      method: 'POST',
      headers: { Cookie: cookieA },
      body: goodForm,
    });
    assert.equal(goodUpload.status, 200);
    const uploadBody = (await goodUpload.json()) as {
      book: { coverImage: string; coverUrl: string };
    };
    assert.ok(uploadBody.book.coverImage.endsWith('.png'));
    uploadedFilename = uploadBody.book.coverImage;
    uploadedCoverUrl = uploadBody.book.coverUrl;
    assert.ok(fs.existsSync(path.join(tmpDir, 'uploads', uploadedFilename)));

    // User A can read own cover
    const coverA = await fetch(`${baseUrl}${uploadedCoverUrl}`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(coverA.status, 200);
    assert.equal(coverA.headers.get('content-type'), 'image/png');

    // Register User B
    const regB = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'erik',
        password: 'strongpassword2',
        displayName: 'Erik',
        inviteCode: 'SECRET-INVITE-42',
      }),
    });
    assert.equal(regB.status, 201);
    cookieB = extractCookie(regB);

    // User B sees 0 books
    const listB = await fetch(`${baseUrl}/api/books`, { headers: { Cookie: cookieB } });
    const listBBody = (await listB.json()) as { books: unknown[] };
    assert.equal(listBBody.books.length, 0);

    // User B cannot access User A's book or cover image
    const bookB = await fetch(`${baseUrl}/api/books/${edition1Id}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(bookB.status, 404);

    const coverB = await fetch(`${baseUrl}${uploadedCoverUrl}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(coverB.status, 404);
  });

  it('exports JSON and CSV and deletes cover files when a book is removed', async () => {
    const jsonExp = await fetch(`${baseUrl}/api/books/export?format=json`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(jsonExp.status, 200);
    const jsonBody = (await jsonExp.json()) as { count: number; books: unknown[] };
    assert.equal(jsonBody.count, 3);

    const csvExp = await fetch(`${baseUrl}/api/books/export?format=csv`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(csvExp.status, 200);
    const csvText = await csvExp.text();
    assert.ok(csvText.includes('Röde Orm'));
    assert.ok(csvText.includes('Jubileumsutgåva'));

    // Delete book with uploaded cover
    const del = await fetch(`${baseUrl}/api/books/${edition1Id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieA },
    });
    assert.equal(del.status, 200);

    // File must be deleted from disk
    assert.equal(fs.existsSync(path.join(tmpDir, 'uploads', uploadedFilename)), false);
  });
});

describe('Subpath hosting (BASE_PATH=/library)', () => {
  let tmpDir: string;
  let instance: AppInstance;
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bokhyllan-subpath-test-'));
    instance = createApp({
      dataDir: tmpDir,
      basePath: '/library',
      nodeEnv: 'test',
      isProduction: false,
      registrationCode: '',
      sessionSecret: 'subpath-test-secret-0123456789abcdef',
    });

    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        assert(addr && typeof addr === 'object');
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves API, cookies, and cover URLs strictly under /library', async () => {
    const health = await fetch(`${baseUrl}/library/api/health`);
    assert.equal(health.status, 200);

    const reg = await fetch(`${baseUrl}/library/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'subpathuser',
        password: 'strongpassword1',
        displayName: 'Subpath User',
      }),
    });
    assert.equal(reg.status, 201);
    const setCookie = reg.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.includes('Path=/library'), `Expected Path=/library in ${setCookie}`);
    const cookie = extractCookie(reg);

    const createRes = await fetch(`${baseUrl}/library/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ title: 'Kallocain', authors: ['Karin Boye'] }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { book: { id: string } };

    const form = new FormData();
    form.append('cover', new Blob([TINY_PNG], { type: 'image/png' }), 'cover.png');
    const upRes = await fetch(`${baseUrl}/library/api/books/${created.book.id}/cover`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: form,
    });
    assert.equal(upRes.status, 200);
    const upBody = (await upRes.json()) as { book: { coverUrl: string } };
    assert.ok(
      upBody.book.coverUrl.startsWith('/library/api/uploads/'),
      `Expected /library/api/uploads/... got ${upBody.book.coverUrl}`
    );

    const imgRes = await fetch(`${baseUrl}${upBody.book.coverUrl}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');

    // English localization via Accept-Language & ?lang=en
    const unauthEn = await fetch(`${baseUrl}/library/api/books`, {
      headers: { 'Accept-Language': 'en' },
    });
    assert.equal(unauthEn.status, 401);
    const unauthEnBody = (await unauthEn.json()) as { error: string };
    assert.equal(unauthEnBody.error, 'You must be logged in.');

    const csvEn = await fetch(`${baseUrl}/library/api/books/export?format=csv&lang=en`, {
      headers: { Cookie: cookie },
    });
    assert.equal(csvEn.status, 200);
    assert.equal(csvEn.headers.get('cache-control'), 'no-store');
    const csvEnText = await csvEn.text();
    assert.ok(csvEnText.includes('Title,Subtitle,Authors,Genre,ISBN-13'));

    // Security headers on HTML/API responses and uploads
    const csp = csvEn.headers.get('content-security-policy') ?? '';
    assert.ok(csp.includes("default-src 'self'"), `Missing CSP default-src: ${csp}`);
    const scriptSrc = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src')) ?? '';
    assert.ok(!scriptSrc.includes("'unsafe-inline'"), `script-src must not allow unsafe-inline: ${scriptSrc}`);

    assert.equal(imgRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(imgRes.headers.get('content-security-policy'), "default-src 'none'; sandbox");

    const authCfgRes = await fetch(`${baseUrl}/library/api/auth/config`);
    assert.equal(authCfgRes.status, 200);
    assert.equal(authCfgRes.headers.get('cache-control'), 'no-store');

    // CSV formula neutralization
    const formulaRes = await fetch(`${baseUrl}/library/api/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ title: '=CMD()', authors: ['Mallory'] }),
    });
    assert.equal(formulaRes.status, 201);
    const csvFormula = await fetch(`${baseUrl}/library/api/books/export?format=csv&lang=en`, {
      headers: { Cookie: cookie },
    });
    const csvFormulaText = await csvFormula.text();
    assert.ok(csvFormulaText.includes("'=CMD()"), `Formula title not neutralized: ${csvFormulaText}`);
  });
});

describe('Cover URL SSRF allowlist', () => {
  it('validates direct and redirect cover URLs strictly', async () => {
    const { isAllowedCoverUrl } = await import('../utils/covers.js');

    assert.ok(isAllowedCoverUrl('https://covers.openlibrary.org/b/id/123-L.jpg'));
    const upgraded = isAllowedCoverUrl('http://books.google.com/books/content?id=123');
    assert.equal(upgraded?.protocol, 'https:');
    assert.equal(isAllowedCoverUrl('https://ia600102.us.archive.org/view_archive.php?file=1.jpg', false), null);
    assert.ok(isAllowedCoverUrl('https://ia600102.us.archive.org/view_archive.php?file=1.jpg', true));

    assert.equal(isAllowedCoverUrl('http://covers.openlibrary.org/b/id/123-L.jpg'), null);
    assert.equal(isAllowedCoverUrl('https://127.0.0.1/secret'), null);
    assert.equal(isAllowedCoverUrl('https://169.254.169.254/latest/meta-data/'), null);
    assert.equal(isAllowedCoverUrl('https://evil.example/image.jpg'), null);
    assert.equal(isAllowedCoverUrl('https://covers.openlibrary.org:8443/b/id/123-L.jpg'), null);
    assert.equal(isAllowedCoverUrl('https://user@covers.openlibrary.org/b/id/123-L.jpg'), null);
  });
});
