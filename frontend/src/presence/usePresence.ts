import { useEffect, useRef, useState } from 'react';
import { SocketClient } from './SocketClient';
import type { RemoteSessionSummary } from '@protocol/socket-events';

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export interface PresenceState {
  status: ConnectionStatus;
  selfSessionId: string | null;
  peers: Map<string, RemoteSessionSummary>;
  sendCursor: (x: number, y: number) => void;
}

/**
 * Manages the Socket.io presence connection for the given backend URL and
 * nickname. Returns reactive state for status / self id / peers, plus a
 * `sendCursor` helper that the canvas event handlers call.
 */
export function usePresence(backendUrl: string, nickname: string): PresenceState {
  const [peers, setPeers] = useState<Map<string, RemoteSessionSummary>>(() => new Map());
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [selfSessionId, setSelfSessionId] = useState<string | null>(null);
  const socketRef = useRef<SocketClient | null>(null);

  useEffect(() => {
    const client = new SocketClient(backendUrl, {
      onConnect: () => {
        setStatus('online');
        client.join(nickname);
      },
      onDisconnect: () => {
        setStatus('offline');
        setPeers(new Map());
        setSelfSessionId(null);
      },
      onRoster: (payload) => {
        setSelfSessionId(payload.selfSessionId);
        const next = new Map<string, RemoteSessionSummary>();
        for (const s of payload.sessions) next.set(s.sessionId, s);
        setPeers(next);
      },
      onJoined: (payload) => {
        setPeers((prev) => {
          if (prev.has(payload.sessionId)) return prev;
          const next = new Map(prev);
          next.set(payload.sessionId, {
            sessionId: payload.sessionId,
            nickname: payload.nickname,
            cursor: null,
          });
          return next;
        });
      },
      onLeft: (payload) => {
        setPeers((prev) => {
          if (!prev.has(payload.sessionId)) return prev;
          const next = new Map(prev);
          next.delete(payload.sessionId);
          return next;
        });
      },
      onCursorBroadcast: (payload) => {
        setPeers((prev) => {
          const existing = prev.get(payload.sessionId);
          const next = new Map(prev);
          next.set(payload.sessionId, {
            sessionId: payload.sessionId,
            nickname: existing?.nickname ?? '(...)',
            cursor: { x: payload.x, y: payload.y },
          });
          return next;
        });
      },
    });
    socketRef.current = client;
    return () => {
      client.disconnect();
      socketRef.current = null;
    };
  }, [backendUrl, nickname]);

  const sendCursor = (x: number, y: number): void => {
    socketRef.current?.sendCursor(x, y);
  };

  return { status, selfSessionId, peers, sendCursor };
}
