import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { io as ioClient, type Socket } from 'socket.io-client';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { createServer, type ServerHandle } from '../../src/server.js';
import {
  Y_DOC_NAME,
  Y_KEYS,
  Y_WEBSOCKET_PATH,
  DEFAULT_STROKE_STYLE,
  type StrokePartial,
} from '@protocol/yjs-doc';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  PresenceRosterPayload,
} from '@protocol/socket-events';

(globalThis as unknown as { WebSocket: typeof WebSocket }).WebSocket ??= WebSocket;

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

interface FullClient {
  socket: ClientSocket;
  doc: Y.Doc;
  provider: WebsocketProvider;
  sessionId: string;
}

async function connectFull(httpUrl: string, wsUrl: string, nickname: string): Promise<FullClient> {
  const socket: ClientSocket = ioClient(httpUrl, { transports: ['websocket'] });
  const roster = new Promise<PresenceRosterPayload>((resolve) => {
    socket.once('presence:roster', resolve);
  });
  socket.emit('presence:join', { nickname });
  const rosterPayload = await roster;

  const doc = new Y.Doc();
  const provider = new WebsocketProvider(wsUrl, Y_DOC_NAME, doc, {
    WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
    connect: true,
  });
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('y-ws sync timeout')), 3000);
    const onSynced = (isSynced: boolean) => {
      if (!isSynced) return;
      clearTimeout(timeout);
      provider.off('sync', onSynced);
      resolve();
    };
    provider.on('sync', onSynced);
  });

  return { socket, doc, provider, sessionId: rosterPayload.selfSessionId };
}

function waitForCondition(check: () => boolean, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - start > timeoutMs) {
        return reject(new Error('waitForCondition timed out'));
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

describe('FR-017 disconnect cleanup', () => {
  let handle: ServerHandle;
  let httpUrl: string;
  let wsUrl: string;

  beforeEach(async () => {
    handle = createServer();
    await new Promise<void>((resolve) => handle.httpServer.listen(0, resolve));
    const { port } = handle.httpServer.address() as AddressInfo;
    httpUrl = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}${Y_WEBSOCKET_PATH}`;
  });

  afterEach(async () => {
    await handle.close();
  });

  it("clears the disconnecting client's inProgressStrokes entry on socket.io disconnect", async () => {
    const a = await connectFull(httpUrl, wsUrl, 'alice');
    const b = await connectFull(httpUrl, wsUrl, 'bob');
    try {
      // A starts a stroke (in-progress, not committed)
      const inProgressA = a.doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
      a.doc.transact(() => {
        inProgressA.set(a.sessionId, {
          id: 'stroke-1',
          points: [{ x: 0, y: 0, t: 0 }],
          style: DEFAULT_STROKE_STYLE,
        });
      });

      // B sees the in-progress entry
      const inProgressB = b.doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
      await waitForCondition(() => inProgressB.has(a.sessionId));
      expect(inProgressB.size).toBe(1);

      // A's socket disconnects without committing the stroke
      const left = new Promise<{ sessionId: string }>((resolve) => {
        b.socket.once('presence:left', resolve);
      });
      a.socket.disconnect();
      a.provider.destroy();
      await left;

      // B observes that the in-progress entry for A is removed
      await waitForCondition(() => !inProgressB.has(a.sessionId));
      expect(inProgressB.has(a.sessionId)).toBe(false);
    } finally {
      b.socket.disconnect();
      b.provider.destroy();
    }
  });

  it("does NOT remove other sessions' completed strokes when one disconnects", async () => {
    const a = await connectFull(httpUrl, wsUrl, 'alice');
    const b = await connectFull(httpUrl, wsUrl, 'bob');
    try {
      // B commits a completed stroke
      const strokesB = b.doc.getArray(Y_KEYS.strokes);
      b.doc.transact(() => {
        strokesB.push([
          {
            id: 'stroke-b',
            authorSessionId: b.sessionId,
            points: [
              { x: 0, y: 0, t: 0 },
              { x: 10, y: 10, t: 10 },
            ],
            style: DEFAULT_STROKE_STYLE,
          },
        ]);
      });

      // A sees it
      const strokesA = a.doc.getArray(Y_KEYS.strokes);
      await waitForCondition(() => strokesA.length === 1);

      // A disconnects (no in-progress)
      const left = new Promise<unknown>((resolve) => {
        b.socket.once('presence:left', resolve);
      });
      a.socket.disconnect();
      a.provider.destroy();
      await left;

      // B's strokes still has the completed stroke
      expect(strokesB.length).toBe(1);
    } finally {
      b.socket.disconnect();
      b.provider.destroy();
    }
  });
});
