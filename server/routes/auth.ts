import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { createAuthMiddleware, mapUserRow } from '../middleware/auth.js';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  timingSafeStringEqual,
  verifyPassword,
} from '../utils/auth.js';
import { isEnglish, tr } from '../utils/i18n.js';

function createRegisterSchema(req: Request) {
  return z.object({
    username: z
      .string()
      .trim()
      .min(3, tr(req, 'Användarnamn måste vara minst 3 tecken.', 'Username must be at least 3 characters.'))
      .max(32, tr(req, 'Användarnamn får vara max 32 tecken.', 'Username may be at most 32 characters.'))
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        tr(
          req,
          'Endast bokstäver (a-z), siffror, punkt, bindestreck och understreck tillåts.',
          'Only letters (a-z), numbers, dots, hyphens, and underscores are allowed.'
        )
      ),
    password: z
      .string()
      .min(8, tr(req, 'Lösenord måste vara minst 8 tecken.', 'Password must be at least 8 characters.'))
      .max(200, tr(req, 'Lösenordet är för långt.', 'Password is too long.')),
    displayName: z
      .string()
      .trim()
      .min(1, tr(req, 'Ange ett visningsnamn.', 'Please enter a display name.'))
      .max(80, tr(req, 'Visningsnamn får vara max 80 tecken.', 'Display name may be at most 80 characters.')),
    libraryName: z
      .string()
      .trim()
      .max(100, tr(req, 'Biblioteksnamn får vara max 100 tecken.', 'Library name may be at most 100 characters.'))
      .optional(),
    inviteCode: z.string().optional(),
  });
}

function createLoginSchema(req: Request) {
  return z.object({
    username: z.string().trim().min(1, tr(req, 'Ange användarnamn.', 'Please enter a username.')),
    password: z.string().min(1, tr(req, 'Ange lösenord.', 'Please enter a password.')),
  });
}

function createUpdateProfileSchema(req: Request) {
  return z.object({
    displayName: z.string().trim().min(1, tr(req, 'Ange ett visningsnamn.', 'Please enter a display name.')).max(80),
    libraryName: z.string().trim().min(1, tr(req, 'Ange ett biblioteksnamn.', 'Please enter a library name.')).max(100),
    libraryDescription: z.string().trim().max(400).default(''),
  });
}

function createChangePasswordSchema(req: Request) {
  return z.object({
    currentPassword: z.string().min(1, tr(req, 'Ange nuvarande lösenord.', 'Please enter your current password.')),
    newPassword: z
      .string()
      .min(8, tr(req, 'Nytt lösenord måste vara minst 8 tecken.', 'New password must be at least 8 characters.'))
      .max(200),
  });
}

interface FullUserRow {
  id: string;
  username: string;
  display_name: string;
  library_name: string;
  library_description: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}

export function createAuthRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config);
  const dummyPasswordHash = hashPassword('bokhyllan-dummy-timing-pad');

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: (req: Request) => ({
      error: tr(req, 'För många försök. Vänta en stund och försök igen.', 'Too many attempts. Please wait and try again.'),
    }),
  });

  const cookiePath = config.basePath || '/';

  function issueSessionCookie(res: Response, userId: string): void {
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const now = new Date();
    const expires = new Date(now.getTime() + config.sessionTtlDays * 24 * 60 * 60 * 1000);

    db.prepare(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    ).run(tokenHash, userId, expires.toISOString(), now.toISOString());

    res.cookie(config.cookieName, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: cookiePath,
      expires,
    });
  }

  router.get('/config', (_req, res) => {
    res.json({
      requiresInviteCode: Boolean(config.registrationCode),
    });
  });

  router.post('/register', authLimiter, (req, res) => {
    const parsed = createRegisterSchema(req).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? tr(req, 'Ogiltiga uppgifter.', 'Invalid input.') });
      return;
    }

    const { username, password, displayName, libraryName, inviteCode } = parsed.data;

    if (config.registrationCode) {
      const provided = (inviteCode ?? '').trim();
      if (!provided || !timingSafeStringEqual(provided, config.registrationCode)) {
        res.status(403).json({ error: tr(req, 'Ogiltig inbjudningskod.', 'Invalid invite code.') });
        return;
      }
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as
      | { id: string }
      | undefined;
    if (existing) {
      res.status(409).json({ error: tr(req, 'Användarnamnet är redan upptaget.', 'That username is already taken.') });
      return;
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const defaultLibName = isEnglish(req) ? `${displayName}'s Library` : `${displayName}s bibliotek`;
    const finalLibraryName =
      libraryName && libraryName.length > 0 ? libraryName : defaultLibName;
    const passwordHash = hashPassword(password);

    db.prepare(`
      INSERT INTO users (id, username, display_name, library_name, library_description, password_hash, created_at, updated_at)
      VALUES (?, ?, ?, ?, '', ?, ?, ?)
    `).run(id, username, displayName, finalLibraryName, passwordHash, now, now);

    issueSessionCookie(res, id);

    const userRow = db
      .prepare('SELECT id, username, display_name, library_name, library_description, created_at, updated_at FROM users WHERE id = ?')
      .get(id) as Omit<FullUserRow, 'password_hash'>;

    res.status(201).json({ user: mapUserRow(userRow) });
  });

  router.post('/login', authLimiter, (req, res) => {
    const parsed = createLoginSchema(req).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? tr(req, 'Ogiltiga uppgifter.', 'Invalid input.') });
      return;
    }

    const { username, password } = parsed.data;
    const row = db
      .prepare(
        'SELECT id, username, display_name, library_name, library_description, password_hash, created_at, updated_at FROM users WHERE username = ?'
      )
      .get(username) as FullUserRow | undefined;

    const passwordOk = verifyPassword(password, row ? row.password_hash : dummyPasswordHash);
    if (!row || !passwordOk) {
      res.status(401).json({ error: tr(req, 'Fel användarnamn eller lösenord.', 'Incorrect username or password.') });
      return;
    }

    issueSessionCookie(res, row.id);
    res.json({ user: mapUserRow(row) });
  });

  router.post('/logout', (req, res) => {
    const rawToken = req.cookies?.[config.cookieName];
    if (typeof rawToken === 'string' && rawToken.length >= 16) {
      const tokenHash = hashSessionToken(rawToken);
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.clearCookie(config.cookieName, { path: cookiePath });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  router.patch('/me', requireAuth, (req, res) => {
    const parsed = createUpdateProfileSchema(req).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? tr(req, 'Ogiltiga uppgifter.', 'Invalid input.') });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE users
      SET display_name = ?, library_name = ?, library_description = ?, updated_at = ?
      WHERE id = ?
    `).run(
      parsed.data.displayName,
      parsed.data.libraryName,
      parsed.data.libraryDescription,
      now,
      req.user!.id
    );

    const updated = db
      .prepare(
        'SELECT id, username, display_name, library_name, library_description, created_at, updated_at FROM users WHERE id = ?'
      )
      .get(req.user!.id) as Omit<FullUserRow, 'password_hash'>;

    res.json({ user: mapUserRow(updated) });
  });

  router.post('/password', authLimiter, requireAuth, (req, res) => {
    const parsed = createChangePasswordSchema(req).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? tr(req, 'Ogiltiga uppgifter.', 'Invalid input.') });
      return;
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as
      | { password_hash: string }
      | undefined;

    if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      res.status(401).json({ error: tr(req, 'Nuvarande lösenord stämmer inte.', 'Current password is incorrect.') });
      return;
    }

    const now = new Date().toISOString();
    const newHash = hashPassword(parsed.data.newPassword);
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      newHash,
      now,
      req.user!.id
    );

    // Invalidate all other sessions for this user
    if (req.sessionTokenHash) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
        req.user!.id,
        req.sessionTokenHash
      );
    }

    res.json({ ok: true });
  });

  return router;
}
