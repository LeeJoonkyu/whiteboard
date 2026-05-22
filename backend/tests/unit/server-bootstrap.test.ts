import { describe, it, expect, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createServer, type ServerHandle } from '../../src/server.js';

describe('server bootstrap', () => {
  let handle: ServerHandle | null = null;

  afterEach(async () => {
    if (handle) {
      await handle.close();
      handle = null;
    }
  });

  it('responds 200 on GET /health', async () => {
    handle = createServer();
    await new Promise<void>((resolve) => handle!.httpServer.listen(0, resolve));
    const { port } = handle.httpServer.address() as AddressInfo;

    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ status: 'ok' });
  });

  it('attaches a WebSocket server for y-websocket upgrades', async () => {
    handle = createServer();
    await new Promise<void>((resolve) => handle!.httpServer.listen(0, resolve));
    // wss is constructed in createServer; just check it's wired
    expect(handle.wss).toBeDefined();
    expect(handle.io).toBeDefined();
  });
});
