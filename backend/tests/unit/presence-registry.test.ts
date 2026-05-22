import { describe, it, expect } from 'vitest';
import { PresenceRegistry, EmptyNicknameError } from '../../src/presence/registry.js';

describe('PresenceRegistry', () => {
  it('rejects empty nickname', () => {
    const registry = new PresenceRegistry();
    expect(() => registry.add('s1', '')).toThrow(EmptyNicknameError);
    expect(() => registry.add('s1', '   ')).toThrow(EmptyNicknameError);
  });

  it('adds and removes sessions', () => {
    const registry = new PresenceRegistry();
    registry.add('s1', 'alice');
    registry.add('s2', 'bob');
    expect(registry.has('s1')).toBe(true);
    expect(registry.has('s2')).toBe(true);
    registry.remove('s1');
    expect(registry.has('s1')).toBe(false);
    expect(registry.has('s2')).toBe(true);
  });

  it('returns roster excluding given sessionId', () => {
    const registry = new PresenceRegistry();
    registry.add('s1', 'alice');
    registry.add('s2', 'bob');
    registry.add('s3', 'carol');

    const others = registry.getRoster('s2');
    expect(others).toHaveLength(2);
    expect(others.map((s) => s.sessionId).sort()).toEqual(['s1', 's3']);
  });

  it('returns full roster when no exclusion given', () => {
    const registry = new PresenceRegistry();
    registry.add('s1', 'alice');
    registry.add('s2', 'bob');
    expect(registry.getRoster()).toHaveLength(2);
  });

  it('updates cursor position', () => {
    const registry = new PresenceRegistry();
    registry.add('s1', 'alice');
    expect(registry.getRoster()[0].cursor).toBeNull();

    registry.updateCursor('s1', 100, 200);
    expect(registry.getRoster()[0].cursor).toEqual({ x: 100, y: 200 });
  });

  it('updateCursor on unknown session is a no-op', () => {
    const registry = new PresenceRegistry();
    expect(() => registry.updateCursor('missing', 1, 2)).not.toThrow();
  });

  it('trims nickname whitespace', () => {
    const registry = new PresenceRegistry();
    registry.add('s1', '  alice  ');
    expect(registry.getRoster()[0].nickname).toBe('alice');
  });

  it('allows duplicate nicknames with different sessionIds', () => {
    const registry = new PresenceRegistry();
    registry.add('s1', 'alice');
    registry.add('s2', 'alice');
    expect(registry.getRoster()).toHaveLength(2);
  });
});
