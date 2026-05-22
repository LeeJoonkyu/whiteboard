import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  PresenceJoinedPayload,
  PresenceLeftPayload,
  PresenceRosterPayload,
  PresenceErrorPayload,
  CursorBroadcastPayload,
} from '@protocol/socket-events';

type IncomingSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface SocketClientListeners {
  onJoined?: (payload: PresenceJoinedPayload) => void;
  onLeft?: (payload: PresenceLeftPayload) => void;
  onRoster?: (payload: PresenceRosterPayload) => void;
  onError?: (payload: PresenceErrorPayload) => void;
  onCursorBroadcast?: (payload: CursorBroadcastPayload) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export class SocketClient {
  private readonly socket: IncomingSocket;
  private selfSessionId: string | null = null;

  constructor(backendUrl: string, listeners: SocketClientListeners = {}) {
    this.socket = io(backendUrl, {
      autoConnect: true,
      reconnection: true,
    }) as IncomingSocket;

    this.socket.on('connect', () => listeners.onConnect?.());
    this.socket.on('disconnect', () => {
      this.selfSessionId = null;
      listeners.onDisconnect?.();
    });

    this.socket.on('presence:roster', (payload) => {
      this.selfSessionId = payload.selfSessionId;
      listeners.onRoster?.(payload);
    });
    this.socket.on('presence:joined', (payload) => listeners.onJoined?.(payload));
    this.socket.on('presence:left', (payload) => listeners.onLeft?.(payload));
    this.socket.on('presence:error', (payload) => listeners.onError?.(payload));
    this.socket.on('cursor:broadcast', (payload) => listeners.onCursorBroadcast?.(payload));
  }

  join(nickname: string): void {
    this.socket.emit('presence:join', { nickname });
  }

  sendCursor(x: number, y: number): void {
    this.socket.emit('cursor:update', { x, y });
  }

  getSelfSessionId(): string | null {
    return this.selfSessionId;
  }

  disconnect(): void {
    this.socket.disconnect();
  }
}
