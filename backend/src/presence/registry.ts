import type { RemoteSessionSummary } from '@protocol/socket-events';

export class EmptyNicknameError extends Error {
  constructor() {
    super('Nickname must not be empty');
    this.name = 'EmptyNicknameError';
  }
}

interface SessionState {
  sessionId: string;
  nickname: string;
  cursor: { x: number; y: number } | null;
}

export class PresenceRegistry {
  private readonly sessions = new Map<string, SessionState>();

  add(sessionId: string, nickname: string): void {
    const trimmed = nickname.trim();
    if (trimmed.length === 0) {
      throw new EmptyNicknameError();
    }
    this.sessions.set(sessionId, { sessionId, nickname: trimmed, cursor: null });
  }

  remove(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  updateCursor(sessionId: string, x: number, y: number): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.cursor = { x, y };
  }

  get(sessionId: string): RemoteSessionSummary | undefined {
    const s = this.sessions.get(sessionId);
    return s ? { sessionId: s.sessionId, nickname: s.nickname, cursor: s.cursor } : undefined;
  }

  getRoster(excludeSessionId?: string): RemoteSessionSummary[] {
    const out: RemoteSessionSummary[] = [];
    for (const session of this.sessions.values()) {
      if (excludeSessionId !== undefined && session.sessionId === excludeSessionId) continue;
      out.push({
        sessionId: session.sessionId,
        nickname: session.nickname,
        cursor: session.cursor,
      });
    }
    return out;
  }
}
