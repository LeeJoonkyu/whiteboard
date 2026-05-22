declare module 'better-sqlite3-session-store' {
  import type { Database as BetterSqliteDatabase } from 'better-sqlite3';
  import type session from 'express-session';

  interface ExpiredOptions {
    clear?: boolean;
    intervalMs?: number;
  }

  interface BetterSqliteStoreOptions {
    client: BetterSqliteDatabase;
    expired?: ExpiredOptions;
  }

  type StoreCtor = new (opts: BetterSqliteStoreOptions) => session.Store;

  // Factory: pass the express-session module, receive a Store class.
  function factory(sessionMod: typeof session): StoreCtor;

  export default factory;
}
