import type { Request } from 'express';

export type AppLanguage = 'sv' | 'en';

export function getRequestLanguage(req: Request): AppLanguage {
  const queryLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : '';
  if (queryLang === 'en' || queryLang.startsWith('en-')) return 'en';
  if (queryLang === 'sv' || queryLang.startsWith('sv-')) return 'sv';

  const accept = String(req.headers['accept-language'] ?? '').trim().toLowerCase();
  if (accept.startsWith('en')) return 'en';
  return 'sv';
}

export function isEnglish(req: Request): boolean {
  return getRequestLanguage(req) === 'en';
}

export function tr(req: Request, sv: string, en: string): string {
  return isEnglish(req) ? en : sv;
}
