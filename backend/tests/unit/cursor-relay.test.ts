import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createServer, type ServerHandle } from '../../src/server.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  PresenceRosterPayload,
} from '@protocol/socket-events';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForRoster(s: ClientSocket): Promise<PresenceRosterPayload> {
  return new Promise((resolve) => {
    s.once('presence:roster', (payload) => resolve(payload));
  });
}

function joinAndWaitForRoster(s: ClientSocket, nickname: string): Promise<PresenceRosterPayload> {
  const p = waitForRoster(s);
  s.emit('presence:join', { nickname });
  return p;
}

describe('cursor relay (presence socket handlers)', () => {
  let handle: ServerHandle;
  let url: string;

  beforeEach(async () => {
    handle = createServer();
    await new Promise<void>((resolve) => handle.httpServer.listen(0, resolve));
    const { port } = handle.httpServer.address() as AddressInfo;
    url = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await handle.close();
  });

  it('rebroadcasts cursor:update from A to B with senderSessionId, not to A', async () => {
    const a: ClientSocket = ioClient(url, { transports: ['websocket'] });
    const b: ClientSocket = ioClient(url, { transports: ['websocket'] });

    try {
      const rosterA = await joinAndWaitForRoster(a, 'alice');
      const rosterB = await joinAndWaitForRoster(b, 'bob');
      expect(rosterA.selfSessionId).not.toBe(rosterB.selfSessionId);

      let receivedByA: unknown = null;
      a.on('cursor:broadcast', (msg) => {
        receivedByA = msg;
      });

      const broadcastSeenByB = new Promise<{ sessionId: string; x: number; y: number }>(
        (resolve) => {
          b.once('cursor:broadcast', resolve);
        }
      );

      a.emit('cursor:update', { x: 123, y: 456 });

      const seen = await broadcastSeenByB;
      expect(seen.sessionId).toBe(rosterA.selfSessionId);
      expect(seen.x).toBe(123);
      expect(seen.y).toBe(456);

      // Small wait to ensure A would have received its own echo if it were going to
      await new Promise((r) => setTimeout(r, 50));
      expect(receivedByA).toBeNull();
    } finally {
      a.disconnect();
      b.disconnect();
    }
  });

  it('rejects empty nickname with presence:error', async () => {
    const a: ClientSocket = ioClient(url, { transports: ['websocket'] });

    try {
      const err = await new Promise<{ code: string }>((resolve) => {
        a.once('presence:error', resolve);
        a.emit('presence:join', { nickname: '   ' });
      });
      expect(err.code).toBe('EMPTY_NICKNAME');
    } finally {
      a.disconnect();
    }
  });

  it('notifies others on disconnect via presence:left', async () => {
    const a: ClientSocket = ioClient(url, { transports: ['websocket'] });
    const b: ClientSocket = ioClient(url, { transports: ['websocket'] });

    try {
      const rosterA = await joinAndWaitForRoster(a, 'alice');
      await joinAndWaitForRoster(b, 'bob');

      const leftSeenByB = new Promise<{ sessionId: string }>((resolve) => {
        b.once('presence:left', resolve);
      });

      a.disconnect();
      const left = await leftSeenByB;
      expect(left.sessionId).toBe(rosterA.selfSessionId);
    } finally {
      b.disconnect();
    }
  });
});
