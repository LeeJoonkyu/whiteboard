# Contract: Shared Auth Types — `shared/protocol/auth.ts`

**Phase**: 1 — Design (Contracts)
**Date**: 2026-05-21
**Plan**: [../plan.md](../plan.md)

`shared/protocol/auth.ts`는 FE/BE가 모두 import하는 TypeScript 타입 정의 모듈이다(헌법 I, II). 본 spec의 새 WebSocket/Socket.io 메시지는 없으므로, 본 파일은 **HTTP API의 request/response payload 타입과 에러 코드 enum**만 포함한다.

---

## 파일 위치

`day04/whiteboard/shared/protocol/auth.ts` (기존 `socket-events.ts`, `yjs-doc.ts`와 같은 패턴)

---

## 타입 정의

```ts
// shared/protocol/auth.ts

// =========================================================================
// User & Identity
// =========================================================================

export type AuthSource = 'local' | 'github' | 'google';

export interface AuthUser {
  id: string;          // uuid v4
  email: string;       // lowercased
  displayName: string; // 1~32 chars
  source: AuthSource;  // 현재 세션이 발급된 수단
}

// =========================================================================
// HTTP request / response bodies
// =========================================================================

export interface SignupRequest {
  email: string;
  password: string;
  displayName: string;
}

export interface SignupResponse {
  user: AuthUser;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: AuthUser;
}

export interface MeResponse {
  user: AuthUser;
}

// =========================================================================
// Error codes (FE는 이 enum으로만 분기, 사용자 메시지는 FE에서 i18n)
// =========================================================================

export type AuthErrorCode =
  | 'invalid_credentials'        // 401 — 이메일/비밀번호 불일치 (필드 식별 미노출)
  | 'not_authenticated'          // 401 — /me 비로그인
  | 'validation_error'           // 400 — 필드 검증 실패
  | 'email_already_registered'   // 409 — 가입 중복
  | 'oauth_failed';              // 400 — OAuth 콜백 실패

export interface AuthErrorResponse {
  error: AuthErrorCode;
  details?: ValidationDetails;   // validation_error 전용
  reason?: OAuthFailureReason;   // oauth_failed 전용
}

export interface ValidationDetails {
  email?: 'invalid_format' | 'too_long';
  password?: 'must_be_at_least_8_chars_and_include_digit';
  displayName?: 'length_must_be_1_to_32' | 'contains_invalid_chars';
}

export type OAuthFailureReason =
  | 'state_mismatch'
  | 'code_exchange_failed'
  | 'user_denied'
  | 'provider_error'
  | 'email_missing';

// =========================================================================
// Presence identity (ws/socket.io에서 backend가 attach하는 식별 정보)
// =========================================================================

export type ParticipantIdentity =
  | {
      kind: 'auth';
      userId: string;
      displayName: string;
      source: AuthSource;
    }
  | {
      kind: 'guest';
      guestId: string;
      displayName: string;
    };
```

---

## 사용 패턴

### Frontend (`frontend/src/auth/api.ts`)

```ts
import type {
  SignupRequest, SignupResponse,
  LoginRequest, LoginResponse,
  MeResponse, AuthErrorResponse, AuthErrorCode,
} from '../../../shared/protocol/auth';

export async function signup(body: SignupRequest): Promise<SignupResponse> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'include',  // 쿠키 자동 부착
  });
  if (!res.ok) throw await res.json() as AuthErrorResponse;
  return res.json();
}
// login(), logout(), me() 동형
```

### Backend (`backend/src/auth/routes.ts`)

```ts
import type {
  SignupRequest, SignupResponse, AuthErrorResponse,
} from '../../../shared/protocol/auth';

router.post('/signup', async (req, res) => {
  const body = req.body as SignupRequest;
  // ... 검증, 해시, INSERT, 세션 발급
  const response: SignupResponse = { user: { ... } };
  res.status(201).json(response);
});
```

### Backend presence 부착 (`backend/src/auth/session.ts`)

```ts
import type { ParticipantIdentity, AuthSource } from '../../../shared/protocol/auth';

export function attachSessionFromCookie(req: IncomingMessage): ParticipantIdentity {
  const session = parseSession(req.headers.cookie);
  if (session) {
    return {
      kind: 'auth',
      userId: session.userId,
      displayName: session.displayName,
      source: session.source as AuthSource,
    };
  }
  return {
    kind: 'guest',
    guestId: nanoid(),
    displayName: req.headers['x-guest-name']?.toString() ?? 'Guest',
  };
}
```

---

## 헌법 준수

- **I. FE/BE Separation**: 양쪽이 같은 타입 파일을 import만 하고 함수 호출은 없음. 비즈니스 로직은 한쪽에만 존재.
- **II. Modularity**: 기존 `socket-events.ts`/`yjs-doc.ts`와 동일한 단일 파일 모듈 패턴. 200줄 이내 유지 목표.
- **III. Test-First**: 본 타입 파일 자체는 런타임 동작이 없어 단위 테스트 불필요. 타입을 사용하는 양쪽 코드의 단위 테스트가 컴파일 시점에 호환성을 검증.

---

## TypeScript path resolution

기존 `tsconfig.json`은 `shared/protocol`을 relative path로 import하고 있다 (예: `../../shared/protocol/socket-events`). 본 `auth.ts`도 동일 패턴 사용. 별도 path alias 추가 없음 (헌법 V).
