import { randomUUID } from 'node:crypto';
import type { Database as BetterSqliteDatabase } from 'better-sqlite3';
import type { AuthSource } from '@protocol/auth';

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string | null;
  created_at: number;
  updated_at: number;
}

export interface IdentityRow {
  id: string;
  user_id: string;
  provider: AuthSource;
  provider_user_id: string | null;
  linked_at: number;
}

export interface UserInsert {
  email: string;
  displayName: string;
  passwordHash: string | null;
}

export interface IdentityInsert {
  userId: string;
  provider: AuthSource;
  providerUserId: string | null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createStore(db: BetterSqliteDatabase) {
  // ── Prepared statements ───────────────────────────────────────────────
  const stmtFindUserByEmail = db.prepare<[string], UserRow>(
    'SELECT * FROM users WHERE email = ?'
  );
  const stmtFindUserById = db.prepare<[string], UserRow>(
    'SELECT * FROM users WHERE id = ?'
  );
  const stmtInsertUser = db.prepare<
    [string, string, string, string | null, number, number]
  >(
    `INSERT INTO users (id, email, display_name, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const stmtUpdateDisplayName = db.prepare<[string, number, string]>(
    'UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?'
  );
  const stmtUpdatePasswordHash = db.prepare<[string, number, string]>(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?'
  );

  const stmtFindIdentityByProvider = db.prepare<[AuthSource, string], IdentityRow>(
    'SELECT * FROM auth_identities WHERE provider = ? AND provider_user_id = ?'
  );
  const stmtListIdentitiesByUser = db.prepare<[string], IdentityRow>(
    'SELECT * FROM auth_identities WHERE user_id = ?'
  );
  const stmtFindLocalIdentityByUser = db.prepare<[string], IdentityRow>(
    "SELECT * FROM auth_identities WHERE user_id = ? AND provider = 'local'"
  );
  const stmtInsertIdentity = db.prepare<
    [string, string, AuthSource, string | null, number]
  >(
    `INSERT INTO auth_identities (id, user_id, provider, provider_user_id, linked_at)
     VALUES (?, ?, ?, ?, ?)`
  );

  // ── Public repository API ─────────────────────────────────────────────
  const users = {
    findByEmail(email: string): UserRow | null {
      return stmtFindUserByEmail.get(normalizeEmail(email)) ?? null;
    },
    findById(id: string): UserRow | null {
      return stmtFindUserById.get(id) ?? null;
    },
    insert(input: UserInsert): UserRow {
      const id = randomUUID();
      const email = normalizeEmail(input.email);
      const now = Date.now();
      stmtInsertUser.run(
        id,
        email,
        input.displayName,
        input.passwordHash,
        now,
        now
      );
      return {
        id,
        email,
        display_name: input.displayName,
        password_hash: input.passwordHash,
        created_at: now,
        updated_at: now,
      };
    },
    updateDisplayName(id: string, displayName: string): void {
      stmtUpdateDisplayName.run(displayName, Date.now(), id);
    },
    setPasswordHash(id: string, passwordHash: string): void {
      stmtUpdatePasswordHash.run(passwordHash, Date.now(), id);
    },
  };

  const identities = {
    findByProvider(provider: AuthSource, providerUserId: string): IdentityRow | null {
      return stmtFindIdentityByProvider.get(provider, providerUserId) ?? null;
    },
    listByUser(userId: string): IdentityRow[] {
      return stmtListIdentitiesByUser.all(userId);
    },
    findLocalByUser(userId: string): IdentityRow | null {
      return stmtFindLocalIdentityByUser.get(userId) ?? null;
    },
    insert(input: IdentityInsert): IdentityRow {
      const id = randomUUID();
      const now = Date.now();
      stmtInsertIdentity.run(
        id,
        input.userId,
        input.provider,
        input.providerUserId,
        now
      );
      return {
        id,
        user_id: input.userId,
        provider: input.provider,
        provider_user_id: input.providerUserId,
        linked_at: now,
      };
    },
  };

  /** Run callback in a single SQLite transaction. */
  function transaction<T>(fn: () => T): T {
    return db.transaction(fn)();
  }

  return { users, identities, transaction };
}

export type Store = ReturnType<typeof createStore>;
