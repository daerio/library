import { DatabaseSync } from 'node:sqlite';

export function initDatabase(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      library_name TEXT NOT NULL,
      library_description TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      work_key TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      authors TEXT NOT NULL DEFAULT '[]',
      authors_text TEXT NOT NULL DEFAULT '',
      genre TEXT NOT NULL DEFAULT '',
      isbn13 TEXT NOT NULL DEFAULT '',
      isbn10 TEXT NOT NULL DEFAULT '',
      edition_label TEXT NOT NULL DEFAULT '',
      format TEXT NOT NULL DEFAULT '',
      publisher TEXT NOT NULL DEFAULT '',
      publish_year INTEGER,
      publish_place TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT '',
      pages INTEGER,
      translator TEXT NOT NULL DEFAULT '',
      illustrator TEXT NOT NULL DEFAULT '',
      openlibrary_edition_key TEXT NOT NULL DEFAULT '',
      condition TEXT NOT NULL DEFAULT '',
      shelf_location TEXT NOT NULL DEFAULT '',
      read_status TEXT NOT NULL DEFAULT 'unread',
      rating INTEGER,
      tags TEXT NOT NULL DEFAULT '[]',
      tags_text TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      acquired_date TEXT NOT NULL DEFAULT '',
      cover_image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_books_user_id ON books(user_id);
    CREATE INDEX IF NOT EXISTS idx_books_user_work_key ON books(user_id, work_key);
    CREATE INDEX IF NOT EXISTS idx_books_user_isbn13 ON books(user_id, isbn13);
    CREATE INDEX IF NOT EXISTS idx_books_user_created_at ON books(user_id, created_at DESC);
  `);

  // Idempotent migration for existing databases created before `genre` column
  const columns = db.prepare('PRAGMA table_info(books)').all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === 'genre')) {
    db.exec("ALTER TABLE books ADD COLUMN genre TEXT NOT NULL DEFAULT '';");
  }

  return db;
}

export function purgeExpiredSessions(db: DatabaseSync): void {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
}
