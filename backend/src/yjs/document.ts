import * as Y from 'yjs';
import { docs as yWebsocketDocs } from 'y-websocket/bin/utils';
import { Y_DOC_NAME } from '@protocol/yjs-doc';

/**
 * Returns the Y.Doc managed by y-websocket for the whiteboard, if one exists.
 * The doc is created on the first y-websocket connection (setupWSConnection
 * wraps it as a WSSharedDoc with sync handlers). Pre-seeding the cache with
 * a plain Y.Doc breaks sync, so callers must accept that this can be null
 * before any client has connected.
 */
export function getDocOrNull(): Y.Doc | null {
  return (yWebsocketDocs.get(Y_DOC_NAME) as Y.Doc | undefined) ?? null;
}

/**
 * Drops the y-websocket doc cache so the next connection creates a fresh
 * WSSharedDoc. Used between tests. Not safe to call while clients are
 * connected in production.
 */
export function resetDoc(): void {
  yWebsocketDocs.clear();
}

export const DOC_NAME = Y_DOC_NAME;
