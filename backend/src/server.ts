import http from 'node:http';
import express, { type Express, Router } from 'express';
import { Server as IOServer, type DefaultEventsMap } from 'socket.io';
import { WebSocketServer } from 'ws';
import { setupWSConnection } from 'y-websocket/bin/utils';
import { Y_WEBSOCKET_PATH } from '@protocol/yjs-doc';
import type { ParticipantIdentity } from '@protocol/auth';
import { getDocOrNull, resetDoc, DOC_NAME } from './yjs/document.js';
import { wirePresenceHandlers } from './presence/socket-handlers.js';
import { openDb } from './lib/db.js';
import { createSessionModule, type SessionModule } from './auth/session.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '@protocol/socket-events';

export interface WhiteboardSocketData {
  identity?: ParticipantIdentity;
}

export type WhiteboardIO = IOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  WhiteboardSocketData
>;

export interface ServerHandle {
  app: Express;
  httpServer: http.Server;
  io: WhiteboardIO;
  wss: WebSocketServer;
  sessionModule: SessionModule;
  close: () => Promise<void>;
}

export interface CreateServerOptions {
  dbPath?: string;
  sessionSecret?: string;
}

export function createServer(opts: CreateServerOptions = {}): ServerHandle {
  resetDoc();
  const app = express();

  // ── Persistence + sessions ────────────────────────────────────────────
  const db = openDb(opts.dbPath);
  const sessionSecret =
    opts.sessionSecret ?? process.env.SESSION_SECRET ?? 'dev-insecure-secret';
  const sessionModule = createSessionModule({ db, secret: sessionSecret });

  app.use(express.json({ limit: '64kb' }));
  app.use(sessionModule.middleware);

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // ── Auth router placeholder ────────────────────────────────────────────
  // Concrete handlers (POST /signup, /login, /logout, GET /me, GET /github,
  // GET /github/callback, GET /google, GET /google/callback) are added in
  // Phase 3 (US1) and Phase 4/5 (US2/US3). For now we mount an empty router
  // so the mount point exists and middleware ordering is final.
  const authRouter = Router();
  app.use('/api/auth', authRouter);

  // Test-only: clears all Y.Doc collections so connected/new clients see a
  // fresh canvas. Used by Playwright between tests. Not authenticated; this
  // server is single-tenant and not internet-exposed.
  app.post('/test/reset', (_req, res) => {
    io.disconnectSockets(true);

    const doc = getDocOrNull();
    if (doc) {
      doc.transact(() => {
        const strokes = doc.getArray('strokes');
        const inProgress = doc.getMap('inProgressStrokes');
        const shapes = doc.getMap('shapes');
        const stickyNotes = doc.getMap('stickyNotes');
        strokes.delete(0, strokes.length);
        inProgress.clear();
        shapes.clear();
        stickyNotes.clear();
      });
    }
    res.status(200).json({ ok: true });
  });

  const httpServer = http.createServer(app);

  const io: WhiteboardIO = new IOServer<
    ClientToServerEvents,
    ServerToClientEvents,
    DefaultEventsMap,
    WhiteboardSocketData
  >(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    pingInterval: 5000,
    pingTimeout: 5000,
  });

  // Attach a ParticipantIdentity to every socket via the session cookie
  // present on the HTTP upgrade request. Failures fall back to guest.
  io.use((socket, next) => {
    sessionModule
      .resolveIdentity(socket.request)
      .then((identity) => {
        socket.data.identity = identity;
        next();
      })
      .catch(() => next());
  });

  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const url = request.url ?? '';
    if (url.startsWith(Y_WEBSOCKET_PATH)) {
      // y-websocket connections inherit identity for future presence/access
      // policy. For now we resolve but do not gate access (FR-018: guests
      // are allowed).
      sessionModule
        .resolveIdentity(request)
        .catch(() => undefined)
        .finally(() => {
          wss.handleUpgrade(request, socket, head, (ws) => {
            wss.emit('connection', ws, request);
          });
        });
    }
  });

  wss.on('connection', (conn, req) => {
    setupWSConnection(conn, req, { docName: DOC_NAME, gc: true });
  });

  wirePresenceHandlers({ io, getDoc: getDocOrNull });

  const close = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });
    await new Promise<void>((resolve) => {
      io.close(() => resolve());
    });
  };

  return { app, httpServer, io, wss, sessionModule, close };
}

export async function startServer(port: number): Promise<ServerHandle> {
  const handle = createServer();
  await new Promise<void>((resolve) => {
    handle.httpServer.listen(port, resolve);
  });
  return handle;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  startServer(port)
    .then(() => {
      console.log(`[whiteboard-backend] listening on :${port}`);
      console.log(`  - Socket.io: /socket.io`);
      console.log(`  - y-websocket: ${Y_WEBSOCKET_PATH}`);
      console.log(`  - Auth API:   /api/auth/*`);
      console.log(`  - Health:     /health`);
    })
    .catch((err) => {
      console.error('[whiteboard-backend] failed to start:', err);
      process.exit(1);
    });
}
