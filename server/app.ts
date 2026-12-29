import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { DatabaseSync } from 'node:sqlite';
import { getConfig, type AppConfig } from './config.js';
import { initDatabase, purgeExpiredSessions } from './db.js';
import { createAuthRouter } from './routes/auth.js';
import { createBooksRouter, createUploadsRouter } from './routes/books.js';
import { createLookupRouter } from './routes/lookup.js';
import { tr } from './utils/i18n.js';

export interface AppInstance {
  app: Express;
  db: DatabaseSync;
  config: AppConfig;
  close: () => void;
}

export function createApp(overrides?: Partial<AppConfig>): AppInstance {
  const config = getConfig(overrides);
  const db = initDatabase(config.dbPath);
  purgeExpiredSessions(db);

  const purgeTimer = setInterval(() => {
    try {
      purgeExpiredSessions(db);
    } catch {
      // ignore transient errors
    }
  }, 6 * 60 * 60 * 1000);
  purgeTimer.unref();

  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://covers.openlibrary.org',
            'https://books.google.com',
            'https://books.googleusercontent.com',
            'https://lh3.googleusercontent.com',
            'https://libris.kb.se',
            'https://image.bokus.com',
            'https://s1.adlibris.com',
            'https://*.archive.org',
          ],
          connectSrc: ["'self'"],
          mediaSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const subRouter = express.Router();

  subRouter.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  subRouter.use('/api/auth', createAuthRouter(db, config));
  subRouter.use('/api/books', createBooksRouter(db, config));
  subRouter.use('/api/uploads', createUploadsRouter(db, config));
  subRouter.use('/api/lookup', createLookupRouter(db, config));

  // Unknown API endpoints return JSON 404
  subRouter.use('/api', (req, res) => {
    res.status(404).json({ error: tr(req, 'API-resursen hittades inte.', 'API endpoint not found.') });
  });

  // Serve built frontend if present
  const clientDistDir = path.resolve(process.cwd(), 'dist', 'client');
  const clientIndexHtml = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(clientIndexHtml)) {
    subRouter.use(express.static(clientDistDir));
    subRouter.get('*', (_req, res) => {
      res.sendFile(clientIndexHtml);
    });
  }

  if (config.basePath) {
    app.get('/api/health', (_req, res) => {
      res.json({ ok: true, timestamp: new Date().toISOString() });
    });
    app.get(config.basePath, (req, res, next) => {
      if (req.originalUrl.split('?')[0] === config.basePath) {
        const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
        res.redirect(301, `${config.basePath}/${qs}`);
        return;
      }
      next();
    });
    app.use(config.basePath, subRouter);
  } else {
    app.use('/', subRouter);
  }

  // Centralized error handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    console.error('[server] Unhandled error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: tr(req, 'Ett internt serverfel inträffade.', 'An internal server error occurred.'),
      });
    }
  });

  return {
    app,
    db,
    config,
    close: () => {
      clearInterval(purgeTimer);
      try {
        db.close();
      } catch {
        // Ignore already closed
      }
    },
  };
}
