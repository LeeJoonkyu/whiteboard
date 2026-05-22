import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { createServer, type ServerHandle } from '../../src/server.js';
import {
  Y_DOC_NAME,
  Y_KEYS,
  Y_WEBSOCKET_PATH,
  type Shape,
} from '@protocol/yjs-doc';

(globalThis as unknown as { WebSocket: typeof WebSocket }).WebSocket ??= WebSocket;

interface NodeClient {
  doc: Y.Doc;
  provider: WebsocketProvider;
}

function connectClient(wsUrl: string): Promise<NodeClient> {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(wsUrl, Y_DOC_NAME, doc, {
    WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
    connect: true,
  });
  return new Promise<NodeClient>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Y-WebSocket sync timeout')), 5000);
    const onSynced = (isSynced: boolean) => {
      if (!isSynced) return;
      clearTimeout(timeout);
      provider.off('sync', onSynced);
      resolve({ doc, provider });
    };
    provider.on('sync', onSynced);
  });
}

function waitForCondition(check: () => boolean, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (check()) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('waitForCondition timed out'));
        return;
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

describe('Shape convergence (FR-012, SC-006)', () => {
  let handle: ServerHandle;
  let wsUrl: string;

  beforeEach(async () => {
    handle = createServer();
    await new Promise<void>((resolve) => handle.httpServer.listen(0, resolve));
    const { port } = handle.httpServer.address() as AddressInfo;
    wsUrl = `ws://127.0.0.1:${port}${Y_WEBSOCKET_PATH}`;
  });

  afterEach(async () => {
    await handle.close();
  });

  it('A adds a shape; B sees it', async () => {
    const a = await connectClient(wsUrl);
    const b = await connectClient(wsUrl);
    try {
      const shapesA = a.doc.getMap<Shape>(Y_KEYS.shapes);
      const shape: Shape = {
        kind: 'rect',
        x: 100,
        y: 100,
        w: 120,
        h: 80,
        authorSessionId: 'sess-a',
      };
      a.doc.transact(() => {
        shapesA.set('shape-1', shape);
      });

      const shapesB = b.doc.getMap<Shape>(Y_KEYS.shapes);
      await waitForCondition(() => shapesB.has('shape-1'));
      expect(shapesB.get('shape-1')).toEqual(shape);
    } finally {
      a.provider.destroy();
      b.provider.destroy();
    }
  });

  it('concurrent moves on the same shape converge to one position on both clients', async () => {
    const a = await connectClient(wsUrl);
    const b = await connectClient(wsUrl);
    try {
      const shapesA = a.doc.getMap<Shape>(Y_KEYS.shapes);
      const shapesB = b.doc.getMap<Shape>(Y_KEYS.shapes);

      // Both start from a shared initial state
      a.doc.transact(() => {
        shapesA.set('shape-1', {
          kind: 'rect',
          x: 0,
          y: 0,
          w: 100,
          h: 100,
          authorSessionId: 'sess-a',
        });
      });
      await waitForCondition(() => shapesB.has('shape-1'));

      // Concurrent moves: A moves right, B moves down. Yjs Y.Map.set is a
      // single-key LWW with deterministic merge by (clock, clientID).
      a.doc.transact(() => {
        const prev = shapesA.get('shape-1');
        if (!prev) throw new Error('expected');
        shapesA.set('shape-1', { ...prev, x: 500, y: 0 });
      });
      b.doc.transact(() => {
        const prev = shapesB.get('shape-1');
        if (!prev) throw new Error('expected');
        shapesB.set('shape-1', { ...prev, x: 0, y: 500 });
      });

      // After both have applied each other's updates, the maps converge.
      await waitForCondition(() => {
        const va = shapesA.get('shape-1');
        const vb = shapesB.get('shape-1');
        return !!va && !!vb && va.x === vb.x && va.y === vb.y;
      }, 3000);

      const finalA = shapesA.get('shape-1')!;
      const finalB = shapesB.get('shape-1')!;
      expect(finalA).toEqual(finalB);

      // The result must be ONE of the two writes (not a merged frankenshape).
      const accepted = [
        { x: 500, y: 0 },
        { x: 0, y: 500 },
      ];
      expect(accepted.some((p) => p.x === finalA.x && p.y === finalA.y)).toBe(true);
    } finally {
      a.provider.destroy();
      b.provider.destroy();
    }
  });
});
