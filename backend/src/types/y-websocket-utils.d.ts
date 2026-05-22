declare module 'y-websocket/bin/utils' {
  import type { IncomingMessage } from 'node:http';
  import type WebSocket from 'ws';
  import type * as Y from 'yjs';

  export interface SetupWSConnectionOptions {
    docName?: string;
    gc?: boolean;
  }

  export function setupWSConnection(
    conn: WebSocket,
    req: IncomingMessage,
    opts?: SetupWSConnectionOptions
  ): void;

  export const docs: Map<string, Y.Doc>;
}
