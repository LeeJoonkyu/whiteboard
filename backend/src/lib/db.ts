import path from 'node:path';
import fs from 'node:fs';
import Database, { type Database as BetterSqliteDatabase } from 'better-sqlite3';

let cached: BetterSqliteDatabase | null = null;

/**
 * Resolve the SQLite file path. Defaults to `./data/auth.db` relative to
 * process.cwd(); honored override is AUTH_DB_PATH env var or explicit arg.
 * `:memory:` is supported for test suites.
 */
export function resolveDbPath(override?: string): string {
  const raw = override ?? process.env.AUTH_DB_PATH ?? './data/auth.db';
  if (raw === ':memory:') return raw;
  return path.isAbsolute(raw) ? raw : path.resolve(process.cwd(), raw);
}

/**
 * Open (or reuse) a connection. Connections are process-singleton because
 * better-sqlite3 is sync and a single shared writer is what we want here.
 * For tests, call openDb(':memory:') to get an isolated instance — that
 * bypasses the cache.
 */
export function openDb(override?: string): BetterSqliteDatabase {
  const resolved = resolveDbPath(override);

  if (resolved === ':memory:') {
    const fresh = new Database(':memory:');
    configureAndMigrate(fresh);
    return fresh;
  }

  if (cached) return cached;

  // Ensure parent directory exists for file-based DBs.
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(resolved);
  configureAndMigrate(db);
  cached = db;
  return db;
}

export function closeDb(): void {
  if (cached) {
    cached.close();
    cached = null;
  }
}

function configureAndMigrate(db: BetterSqliteDatabase): void {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
}

/**
 * Idempotent schema creation. Per data-model.md:
 *   - users (uuid id, unique lowercased email, optional password_hash)
 *   - auth_identities (user_id, provider, provider_user_id with partial unique)
 * The sessions table is owned by better-sqlite3-session-store.
 */
export function runMigrations(db: BetterSqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      email         TEXT NOT NULL,
      display_name  TEXT NOT NULL,
      password_hash TEXT,
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email);

    CREATE TABLE IF NOT EXISTS auth_identities (
      id               TEXT PRIMARY KEY,
      user_id          TEXT NOT NULL,
      provider         TEXT NOT NULL,
      provider_user_id TEXT,
      linked_at        INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS auth_identities_provider_unique
      ON auth_identities(provider, provider_user_id)
      WHERE provider_user_id IS NOT NULL;

    CREATE INDEX IF NOT EXISTS auth_identities_user_idx
      ON auth_identities(user_id);
  `);
}
