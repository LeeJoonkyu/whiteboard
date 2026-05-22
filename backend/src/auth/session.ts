import type { IncomingMessage, RequestListener } from 'node:http';
import { createHmac } from 'node:crypto';
import type { Database as BetterSqliteDatabase } from 'better-sqlite3';
import session, { type Session, type SessionData } from 'express-session';
// CommonJS factory. Returns a class taking the express-session module.
import betterSqlite3SessionStoreFactory from 'better-sqlite3-session-store';
import { nanoid } from 'nanoid';
import { parse as parseCookie } from 'cookie';
import type { AuthSource, ParticipantIdentity } from '@protocol/auth';

const SESSION_COOKIE = 'wb.sid';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Augment express-session types with the fields we store per session.
declare module 'express-session' {
  interface SessionData {
    userId?: string;
    displayName?: string;
    source?: AuthSource;
  }
}

export interface SessionDeps {
  db: BetterSqliteDatabase;
  secret: string;
  ttlDays?: number;
  secureCookie?: boolean; // override; default = NODE_ENV === 'production'
}

export interface SessionModule {
  middleware: ReturnType<typeof session>;
  /** Express middleware for the `/api/auth/*` routes; identical to `middleware`. */
  apply: RequestListener;
  /** Resolve a participant identity for a raw IncomingMessage (ws upgrade, socket.io). */
  resolveIdentity: (req: IncomingMessage) => Promise<ParticipantIdentity>;
  /** Underlying store instance (for direct admin / test use). */
  store: session.Store;
}

interface BetterSqliteStoreOptions {
  client: BetterSqliteDatabase;
  expired?: { clear?: boolean; intervalMs?: number };
}

export function createSessionModule(deps: SessionDeps): SessionModule {
  const ttlDays = deps.ttlDays ?? Number(process.env.SESSION_TTL_DAYS ?? 7);
  const maxAge = Math.max(0, Math.floor(ttlDays * ONE_DAY_MS));
  const secure = deps.secureCookie ?? process.env.NODE_ENV === 'production';

  // The factory expects the express-session module so it can subclass Store.
  const SQLiteStore = (betterSqliteDefault(betterSqlite3SessionStoreFactory))(session);
  const store = new SQLiteStore({
    client: deps.db,
    // 24h sweep of expired rows.
    expired: { clear: true, intervalMs: 24 * 60 * 60 * 1000 },
  } satisfies BetterSqliteStoreOptions);

  const middleware = session({
    name: SESSION_COOKIE,
    secret: deps.secret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge,
    },
  });

  /**
   * Parse the `wb.sid` cookie on a raw IncomingMessage and look up the
   * session. If no valid session exists, return a fresh guest identity.
   *
   * Used by ws upgrade and socket.io handshake so the same cookie flows
   * through all transports.
   */
  async function resolveIdentity(req: IncomingMessage): Promise<ParticipantIdentity> {
    const raw = req.headers.cookie ?? '';
    const cookies = raw ? parseCookie(raw) : {};
    const signed = cookies[SESSION_COOKIE];

    const sid = signed ? unsignCookie(signed, deps.secret) : null;
    if (sid) {
      const data = await getSession(store, sid);
      if (data && data.userId) {
        return {
          kind: 'auth',
          userId: data.userId,
          displayName: data.displayName ?? 'User',
          source: (data.source as AuthSource) ?? 'local',
        };
      }
    }

    return {
      kind: 'guest',
      guestId: nanoid(),
      displayName: 'Guest',
    };
  }

  return { middleware, apply: middleware as RequestListener, resolveIdentity, store };
}

/**
 * Strip the `s:` prefix + HMAC signature applied by express-session.
 * Returns the raw session id on success, null on signature mismatch.
 * Mirrors the verification logic of the `cookie-signature` package.
 */
function unsignCookie(input: string, secret: string): string | null {
  if (!input.startsWith('s:')) return null;
  const body = input.slice(2);
  const sepIdx = body.lastIndexOf('.');
  if (sepIdx < 0) return null;
  const value = body.slice(0, sepIdx);
  const signature = body.slice(sepIdx + 1);
  const expected = hmac256(value, secret);
  return timingSafeEqualHex(signature, expected) ? value : null;
}

function hmac256(value: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(value)
    .digest('base64')
    .replace(/=+$/, '');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function getSession(
  store: session.Store,
  sid: string
): Promise<SessionData | null> {
  return new Promise((resolve) => {
    store.get(sid, (err, sess) => {
      if (err || !sess) return resolve(null);
      // express-session sometimes wraps with .cookie metadata; we only care
      // about user fields.
      resolve(sess as SessionData);
    });
  });
}

/**
 * better-sqlite3-session-store ships as a default export under ESM
 * interop; this normalizes the shape.
 */
function betterSqliteDefault(
  mod: typeof betterSqlite3SessionStoreFactory | { default: typeof betterSqlite3SessionStoreFactory }
): typeof betterSqlite3SessionStoreFactory {
  if (typeof mod === 'function') return mod;
  return (mod as { default: typeof betterSqlite3SessionStoreFactory }).default;
}

/** Generate a Express `req.session.regenerate` Promise wrapper. */
export function regenerateSession(
  req: { session: Session },
  data: Partial<SessionData>
): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      Object.assign(req.session, data);
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

/** Destroy current session and clear the cookie. */
export function destroySession(req: { session: Session }): Promise<void> {
  return new Promise((resolve) => {
    req.session.destroy(() => resolve());
  });
}

export { SESSION_COOKIE };
