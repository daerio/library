import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { lookupByIsbn, lookupEditions, searchWorks } from '../services/lookup.js';
import { cleanIsbn } from '../utils/isbn.js';
import { tr } from '../utils/i18n.js';

export function createLookupRouter(db: DatabaseSync, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db, config);

  const lookupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: (req: Parameters<typeof tr>[0]) => ({
      error: tr(req, 'För många sökningar. Vänta en stund och försök igen.', 'Too many lookups. Please wait and try again.'),
    }),
  });

  router.use(requireAuth);
  router.use(lookupLimiter);

  router.get('/isbn/:isbn', async (req, res) => {
    const raw = req.params.isbn ?? '';
    const cleaned = cleanIsbn(raw);
    if (cleaned.length !== 10 && cleaned.length !== 13) {
      res.status(400).json({ error: tr(req, 'Ange ett giltigt ISBN-10 eller ISBN-13.', 'Please enter a valid ISBN-10 or ISBN-13.') });
      return;
    }

    const result = await lookupByIsbn(cleaned);
    res.json(result);
  });

  router.get('/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
    if (q.length < 2) {
      res.json({ works: [] });
      return;
    }

    const works = await searchWorks(q);
    res.json({ works });
  });

  router.get('/editions', async (req, res) => {
    const workKey = typeof req.query.workKey === 'string' ? req.query.workKey.trim().slice(0, 120) : '';
    const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 200) : '';
    const author = typeof req.query.author === 'string' ? req.query.author.trim().slice(0, 200) : '';

    if (!workKey && !title) {
      res.status(400).json({ error: tr(req, 'Ange workKey eller titel.', 'Please provide a workKey or title.') });
      return;
    }

    const editions = await lookupEditions({ workKey, title, author });
    res.json({ editions });
  });

  return router;
}
