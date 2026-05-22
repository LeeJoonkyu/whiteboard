import type { Server as IOServer, Socket, DefaultEventsMap } from 'socket.io';
import { nanoid } from 'nanoid';
import * as Y from 'yjs';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  PresenceJoinPayload,
  CursorUpdatePayload,
} from '@protocol/socket-events';
import type { ParticipantIdentity } from '@protocol/auth';
import { Y_KEYS } from '@protocol/yjs-doc';
import { PresenceRegistry, EmptyNicknameError } from './registry.js';

export interface WhiteboardSocketData {
  identity?: ParticipantIdentity;
}

type WhiteboardIO = IOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  WhiteboardSocketData
>;
type WhiteboardSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  WhiteboardSocketData
>;

interface SocketContext {
  sessionId: string;
  joined: boolean;
}

export interface WirePresenceOptions {
  io: WhiteboardIO;
  getDoc: () => Y.Doc | null;
  registry?: PresenceRegistry;
}

export function wirePresenceHandlers(opts: WirePresenceOptions): PresenceRegistry {
  const { io, getDoc } = opts;
  const registry = opts.registry ?? new PresenceRegistry();

  io.on('connection', (socket: WhiteboardSocket) => {
    const ctx: SocketContext = { sessionId: nanoid(), joined: false };

    socket.on('presence:join', (payload: PresenceJoinPayload) => {
      try {
        registry.add(ctx.sessionId, payload.nickname);
        ctx.joined = true;
      } catch (err) {
        if (err instanceof EmptyNicknameError) {
          socket.emit('presence:error', { code: 'EMPTY_NICKNAME', message: err.message });
        } else {
          socket.emit('presence:error', {
            code: 'JOIN_FAILED',
            message: err instanceof Error ? err.message : 'unknown',
          });
        }
        return;
      }

      const joined = registry.get(ctx.sessionId);
      if (!joined) return;

      socket.emit('presence:roster', {
        selfSessionId: ctx.sessionId,
        sessions: registry.getRoster(ctx.sessionId),
      });

      socket.broadcast.emit('presence:joined', {
        sessionId: ctx.sessionId,
        nickname: joined.nickname,
      });
    });

    socket.on('cursor:update', (payload: CursorUpdatePayload) => {
      if (!ctx.joined) return;
      registry.updateCursor(ctx.sessionId, payload.x, payload.y);
      socket.broadcast.emit('cursor:broadcast', {
        sessionId: ctx.sessionId,
        x: payload.x,
        y: payload.y,
      });
    });

    socket.on('disconnect', () => {
      if (!ctx.joined) return;
      registry.remove(ctx.sessionId);
      cleanupInProgressStroke(getDoc(), ctx.sessionId);
      socket.broadcast.emit('presence:left', { sessionId: ctx.sessionId });
    });
  });

  return registry;
}

function cleanupInProgressStroke(doc: Y.Doc | null, sessionId: string): void {
  if (!doc) return;
  const inProgress = doc.getMap(Y_KEYS.inProgressStrokes);
  if (!inProgress.has(sessionId)) return;
  doc.transact(() => {
    inProgress.delete(sessionId);
  });
}
