import BetterSqlite3, { type Database } from 'better-sqlite3';

export type { Database };

/**
 * Initialises the SQLite database at `dbPath`, creates required tables,
 * and enables WAL mode for better concurrent read performance.
 */
export function initDatabase(dbPath: string): Database {
  const db = new BetterSqlite3(dbPath);

  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      file_path    TEXT    UNIQUE NOT NULL,
      title        TEXT    NOT NULL,
      tags         TEXT    NOT NULL DEFAULT '[]',
      category     TEXT,
      content_hash TEXT    NOT NULL,
      indexed_at   TEXT    NOT NULL,
      chunk_count  INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      content     TEXT    NOT NULL,
      embedding   BLOB,
      token_count INTEGER NOT NULL DEFAULT 0
    );
  `);

  return db;
}
