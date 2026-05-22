import { useEffect, useState } from 'react';
import { NicknameEntry } from './ui/NicknameEntry';
import { CanvasPhase } from './CanvasPhase';
import { AuthProvider, useAuth } from './auth/AuthContext';

type GuestPhase =
  | { kind: 'login' }                       // landing for anon users
  | { kind: 'nickname' }                    // guest path (existing flow)
  | { kind: 'canvas-guest'; nickname: string };

function Shell() {
  const auth = useAuth();
  const [guestPhase, setGuestPhase] = useState<GuestPhase>({ kind: 'login' });

  // When the user logs in or out, reset the guest sub-phase.
  useEffect(() => {
    if (auth.status === 'authed') {
      setGuestPhase({ kind: 'login' });
    }
  }, [auth.status]);

  if (auth.status === 'loading') {
    return <div className="app app--loading">Loading…</div>;
  }

  if (auth.status === 'authed' && auth.user) {
    return <CanvasPhase nickname={auth.user.displayName} />;
  }

  // anon flows
  if (guestPhase.kind === 'nickname') {
    return (
      <div className="app app--nickname">
        <NicknameEntry
          onJoin={(nickname) => setGuestPhase({ kind: 'canvas-guest', nickname })}
        />
      </div>
    );
  }

  if (guestPhase.kind === 'canvas-guest') {
    return <CanvasPhase nickname={guestPhase.nickname} />;
  }

  // kind === 'login' (default landing for anon users).
  // The dedicated LoginPage/SignupPage components arrive in Phase 3 (US1).
  // Until then, jump straight to the guest path so we don't block dev work.
  return (
    <div className="app app--login">
      <div className="app__landing">
        <h1>Whiteboard</h1>
        <p>로그인 페이지는 Phase 3(US1)에서 추가됩니다. 우선 게스트로 입장하세요.</p>
        <button type="button" onClick={() => setGuestPhase({ kind: 'nickname' })}>
          게스트로 입장
        </button>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
