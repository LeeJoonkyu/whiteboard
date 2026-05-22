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
  DEFAULT_STROKE_STYLE,
  type Stroke,
  type StrokePartial,
} from '@protocol/yjs-doc';

// y-websocket expects a global WebSocket in Node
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

function makePartial(id: string): StrokePartial {
  return {
    id,
    points: [
      { x: 0, y: 0, t: 0 },
      { x: 10, y: 10, t: 10 },
      { x: 20, y: 5, t: 20 },
    ],
    style: DEFAULT_STROKE_STYLE,
  };
}

function waitForStrokeCount(doc: Y.Doc, target: number, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const strokes = doc.getArray<Stroke>(Y_KEYS.strokes);
    if (strokes.length >= target) {
      resolve();
      return;
    }
    const timeout = setTimeout(() => {
      strokes.unobserve(onChange);
      reject(new Error(`expected ${target} strokes within ${timeoutMs}ms, saw ${strokes.length}`));
    }, timeoutMs);
    const onChange = () => {
      if (strokes.length >= target) {
        clearTimeout(timeout);
        strokes.unobserve(onChange);
        resolve();
      }
    };
    strokes.observe(onChange);
  });
}

describe('Stroke convergence (Yjs + y-websocket)', () => {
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

  it('two clients converge on a single completed stroke', async () => {
    const a = await connectClient(wsUrl);
    const b = await connectClient(wsUrl);
    try {
      const strokesA = a.doc.getArray<Stroke>(Y_KEYS.strokes);
      const inProgressA = a.doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);

      // Client A: start a stroke, then commit.
      a.doc.transact(() => {
        inProgressA.set('sess-a', makePartial('stroke-1'));
      });

      a.doc.transact(() => {
        const partial = inProgressA.get('sess-a');
        if (!partial) throw new Error('expected partial');
        strokesA.push([{ ...partial, authorSessionId: 'sess-a' }]);
        inProgressA.delete('sess-a');
      });

      await waitForStrokeCount(b.doc, 1);

      const strokesB = b.doc.getArray<Stroke>(Y_KEYS.strokes);
      const inProgressB = b.doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
      expect(strokesB.length).toBe(1);
      expect(inProgressB.size).toBe(0);
      expect(strokesB.get(0).id).toBe('stroke-1');
      expect(strokesB.get(0).authorSessionId).toBe('sess-a');
      expect(strokesB.get(0).points).toHaveLength(3);
    } finally {
      a.provider.destroy();
      b.provider.destroy();
    }
  });

  it('streaming partial points then committing leaves only the final stroke', async () => {
    const a = await connectClient(wsUrl);
    const b = await connectClient(wsUrl);
    try {
      const inProgressA = a.doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
      const strokesA = a.doc.getArray<Stroke>(Y_KEYS.strokes);

      // Stream: 3 incremental partial updates
      a.doc.transact(() => {
        inProgressA.set('sess-a', {
          id: 'stroke-1',
          points: [{ x: 0, y: 0, t: 0 }],
          style: DEFAULT_STROKE_STYLE,
        });
      });
      for (let i = 1; i <= 3; i++) {
        const current = inProgressA.get('sess-a');
        if (!current) throw new Error('expected current');
        a.doc.transact(() => {
          inProgressA.set('sess-a', {
            ...current,
            points: [...current.points, { x: i * 10, y: i * 10, t: i * 50 }],
          });
        });
      }

      // Commit
      a.doc.transact(() => {
        const partial = inProgressA.get('sess-a');
        if (!partial) throw new Error('expected partial');
        strokesA.push([{ ...partial, authorSessionId: 'sess-a' }]);
        inProgressA.delete('sess-a');
      });

      await waitForStrokeCount(b.doc, 1);

      const strokesB = b.doc.getArray<Stroke>(Y_KEYS.strokes);
      const inProgressB = b.doc.getMap<StrokePartial>(Y_KEYS.inProgressStrokes);
      expect(strokesB.length).toBe(1);
      expect(inProgressB.size).toBe(0);
      expect(strokesB.get(0).points).toHaveLength(4); // initial + 3 streamed
    } finally {
      a.provider.destroy();
      b.provider.destroy();
    }
  });
});
