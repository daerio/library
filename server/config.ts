import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface AppConfig {
  port: number;
  host: string;
  nodeEnv: string;
  isProduction: boolean;
  basePath: string;
  dataDir: string;
  uploadsDir: string;
  dbPath: string;
  sessionSecret: string;
  registrationCode: string;
  trustProxy: boolean;
  sessionTtlDays: number;
  cookieName: string;
}

function normalizeBasePath(raw: string | undefined): string {
  const cleaned = (raw ?? '').trim().replace(/^\/+|\/+$/g, '');
  return cleaned ? `/${cleaned}` : '';
}

export function getConfig(overrides?: Partial<AppConfig>): AppConfig {
  const nodeEnv = overrides?.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const basePath = normalizeBasePath(overrides?.basePath ?? process.env.BASE_PATH);
  const dataDir = path.resolve(overrides?.dataDir ?? process.env.DATA_DIR ?? './data');
  const uploadsDir = overrides?.uploadsDir ?? path.join(dataDir, 'uploads');
  const dbPath = overrides?.dbPath ?? path.join(dataDir, 'library.db');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  const envSecret = process.env.SESSION_SECRET?.trim();
  const sessionSecret =
    overrides?.sessionSecret ??
    (envSecret && envSecret.length >= 16 ? envSecret : crypto.randomBytes(32).toString('hex'));

  if (isProduction && !overrides?.sessionSecret && (!envSecret || envSecret.length < 16)) {
    console.warn(
      '[config] WARNING: SESSION_SECRET is missing or short in production. Sessions are stored hashed in SQLite, but set a strong SESSION_SECRET in .env.'
    );
  }

  return {
    port: overrides?.port ?? Number(process.env.PORT ?? 3000),
    host: overrides?.host ?? process.env.HOST ?? '127.0.0.1',
    nodeEnv,
    isProduction,
    basePath,
    dataDir,
    uploadsDir,
    dbPath,
    sessionSecret,
    registrationCode: overrides?.registrationCode ?? (process.env.REGISTRATION_CODE?.trim() ?? ''),
    trustProxy: overrides?.trustProxy ?? process.env.TRUST_PROXY === 'true',
    sessionTtlDays: overrides?.sessionTtlDays ?? Math.max(1, Number(process.env.SESSION_TTL_DAYS ?? 30)),
    cookieName: overrides?.cookieName ?? 'library_session',
  };
}
