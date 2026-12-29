import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type { UserDTO } from '../types.js';
import { hashSessionToken } from '../utils/auth.js';
import { tr } from '../utils/i18n.js';

interface UserRow {
  id: string;
  username: string;
  display_name: string;
  library_name: string;
  library_description: string;
  created_at: string;
  updated_at: string;
  expires_at: string;
}

export function mapUserRow(row: Omit<UserRow, 'expires_at'>): UserDTO {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    libraryName: row.library_name,
    libraryDescription: row.library_description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createAuthMiddleware(db: DatabaseSync, config: AppConfig) {
  const getSessionStmt = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.library_name, u.library_description,
           u.created_at, u.updated_at, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `);

  const deleteSessionStmt = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const cookiePath = config.basePath || '/';

  return function requireAuth(req: Request, res: Response, next: NextFunction): void {
    const rawToken = req.cookies?.[config.cookieName];
    if (typeof rawToken !== 'string' || rawToken.length < 16) {
      res.status(401).json({ error: tr(req, 'Du måste vara inloggad.', 'You must be logged in.') });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const row = getSessionStmt.get(tokenHash) as UserRow | undefined;

    if (!row) {
      res.clearCookie(config.cookieName, { path: cookiePath });
      res.status(401).json({
        error: tr(req, 'Sessionen är ogiltig eller har gått ut.', 'Your session is invalid or has expired.'),
      });
      return;
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      deleteSessionStmt.run(tokenHash);
      res.clearCookie(config.cookieName, { path: cookiePath });
      res.status(401).json({
        error: tr(req, 'Sessionen har gått ut. Logga in igen.', 'Your session has expired. Please log in again.'),
      });
      return;
    }

    req.user = mapUserRow(row);
    req.sessionTokenHash = tokenHash;
    next();
  };
}
