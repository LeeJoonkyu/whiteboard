export interface PresenceJoinPayload {
  nickname: string;
}

export interface PresenceJoinedPayload {
  sessionId: string;
  nickname: string;
}

export interface PresenceLeftPayload {
  sessionId: string;
}

export interface RemoteSessionSummary {
  sessionId: string;
  nickname: string;
  cursor: { x: number; y: number } | null;
}

export interface PresenceRosterPayload {
  selfSessionId: string;
  sessions: RemoteSessionSummary[];
}

export interface PresenceErrorPayload {
  code: 'EMPTY_NICKNAME' | 'JOIN_FAILED';
  message: string;
}

export interface CursorUpdatePayload {
  x: number;
  y: number;
}

export interface CursorBroadcastPayload {
  sessionId: string;
  x: number;
  y: number;
}

export interface ClientToServerEvents {
  'presence:join': (payload: PresenceJoinPayload) => void;
  'cursor:update': (payload: CursorUpdatePayload) => void;
}

export interface ServerToClientEvents {
  'presence:joined': (payload: PresenceJoinedPayload) => void;
  'presence:left': (payload: PresenceLeftPayload) => void;
  'presence:roster': (payload: PresenceRosterPayload) => void;
  'presence:error': (payload: PresenceErrorPayload) => void;
  'cursor:broadcast': (payload: CursorBroadcastPayload) => void;
}

export const SOCKET_IO_PATH = '/socket.io';
