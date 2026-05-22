# Contract: HTTP API — /api/auth/*

**Phase**: 1 — Design (Contracts)
**Date**: 2026-05-21
**Plan**: [../plan.md](../plan.md)

REST 엔드포인트 8개. 모든 요청·응답은 `application/json` (302 리다이렉트 제외). 세션 쿠키 이름은 `connect.sid` (express-session 기본값) — 명시 설정으로 `wb.sid`로 변경한다(다른 앱과 충돌 방지).

JSON payload의 TypeScript 타입 정의는 `shared/protocol/auth.ts`에 위치 — [auth-events.md](./auth-events.md) 참조.

---

## 공통 정책

| 항목 | 규칙 |
|---|---|
| 세션 쿠키 이름 | `wb.sid` |
| 쿠키 속성 | `HttpOnly`, `SameSite=Lax`, `Secure` (production), `Path=/`, `Max-Age=604800` (7일) |
| 인증 실패 응답 | 항상 `401 {"error":"invalid_credentials"}` — 필드 식별 정보 미노출 (FR-007, SC-004) |
| 입력 검증 실패 | `400 {"error":"validation_error","details":{...}}` |
| Rate limit | (out of scope, 후속 feature) |
| CORS | 동일 출처 가정 (frontend가 backend를 `/api/*` 프록시로 호출) — Vite dev 서버 `server.proxy` 설정 |

---

## 1. POST /api/auth/signup

이메일 회원가입 + 자동 로그인.

**Request body**:
```json
{
  "email": "alice@example.com",
  "password": "hunter2025",
  "displayName": "Alice"
}
```

**Response 201 Created** (Set-Cookie 포함):
```json
{
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "alice@example.com",
    "displayName": "Alice",
    "source": "local"
  }
}
```

**Response 400 Bad Request** (검증 실패):
```json
{
  "error": "validation_error",
  "details": {
    "email": "invalid_format",
    "password": "must_be_at_least_8_chars_and_include_digit",
    "displayName": "length_must_be_1_to_32"
  }
}
```

**Response 409 Conflict** (이메일 중복, FR-005):
```json
{ "error": "email_already_registered" }
```

**서버 동작**:
1. 입력 검증 (이메일 형식, 비밀번호 정책, displayName 길이)
2. `users` 조회 by lowercased email → 존재하면 409
3. argon2id 해시 생성
4. 트랜잭션: `users` INSERT + `auth_identities (provider='local')` INSERT
5. 세션 발급, Set-Cookie

---

## 2. POST /api/auth/login

이메일 로그인.

**Request body**:
```json
{ "email": "alice@example.com", "password": "hunter2025" }
```

**Response 200 OK** (Set-Cookie 포함):
```json
{
  "user": {
    "id": "550e...",
    "email": "alice@example.com",
    "displayName": "Alice",
    "source": "local"
  }
}
```

**Response 401 Unauthorized** (FR-007, SC-004):
```json
{ "error": "invalid_credentials" }
```

(이메일 미존재, 비밀번호 불일치, OAuth-only 계정의 비밀번호 로그인 시도 — 모두 동일 응답)

**서버 동작**:
1. `users` 조회 by lowercased email
2. 미존재 → 401 (단, 타이밍 공격 방지를 위해 dummy argon2 verify 호출로 시간 정렬)
3. 존재 + `password_hash IS NULL` → 401
4. argon2.verify(hash, password) → false면 401
5. 세션 발급, Set-Cookie

---

## 3. POST /api/auth/logout

현재 세션 종료 (FR-013).

**Request**: 본문 없음, 세션 쿠키 첨부

**Response 204 No Content** (Set-Cookie로 쿠키 만료)

**서버 동작**:
1. `req.session.destroy()` → store에서 행 삭제
2. `res.clearCookie('wb.sid')` 후 204

비인증 호출도 204로 응답 (멱등).

---

## 4. GET /api/auth/me

현재 세션 사용자 조회 — 프론트엔드 로딩 단계에서 호출.

**Request**: 세션 쿠키 첨부

**Response 200 OK**:
```json
{
  "user": {
    "id": "550e...",
    "email": "alice@example.com",
    "displayName": "Alice",
    "source": "github"
  }
}
```

**Response 401 Unauthorized** (비로그인):
```json
{ "error": "not_authenticated" }
```

**서버 동작**: 세션 검증 → 미인증이면 401, 인증이면 세션의 캐시된 displayName/source 반환 (DB 조회 없이도 가능)

---

## 5. GET /api/auth/github

GitHub OAuth 시작 — 302 리다이렉트.

**Request**: 없음 (브라우저가 `window.location` 또는 `<a>`로 호출)

**Response 302 Found**:
```
Location: https://github.com/login/oauth/authorize?client_id=...&state=...&scope=user:email
Set-Cookie: wb.oauth_state=<base64url>; HttpOnly; SameSite=Lax; Max-Age=600; Path=/api/auth/github
```

**서버 동작**:
1. `arctic`의 GitHub provider로 authorize URL 생성 (`scope=user:email`)
2. state를 단명(`Max-Age=600`) 쿠키로 set
3. 302

---

## 6. GET /api/auth/github/callback

GitHub OAuth 콜백.

**Query**: `code`, `state`
**Cookie**: `wb.oauth_state`

**Response 302 Found** (성공, Set-Cookie sid):
```
Location: /
Set-Cookie: wb.sid=<signed-sid>; HttpOnly; ...
Set-Cookie: wb.oauth_state=; Max-Age=0  (state 쿠키 삭제)
```

**Response 400 Bad Request** (state 불일치, code 누락, provider 에러):
```json
{ "error": "oauth_failed", "reason": "state_mismatch | code_exchange_failed | user_denied" }
```
(또는 사용자 친화적 페이지로 302 — 본 spec은 JSON 응답으로 단순화하고 FE에서 처리)

**서버 동작**:
1. state 쿠키 ↔ query state 비교 — 불일치 시 400
2. `arctic`으로 code → access token 교환
3. GitHub API `/user`, `/user/emails` 호출하여 user info + verified email 획득
4. `resolveOAuthLogin(provider='github', providerUserId, email, emailVerified, displayName)` 호출
5. 세션 발급 → 302 `/`

---

## 7. GET /api/auth/google

Google OAuth 시작 — 6번과 동일 구조.

**Response 302 Found**:
```
Location: https://accounts.google.com/o/oauth2/v2/auth?client_id=...&state=...&scope=openid%20email%20profile&code_challenge=...&code_challenge_method=S256
Set-Cookie: wb.oauth_state=...; ...; Path=/api/auth/google
Set-Cookie: wb.oauth_verifier=...; ...; Path=/api/auth/google  (PKCE verifier)
```

**서버 동작**: arctic Google provider로 PKCE 포함 authorize URL 생성. state와 code_verifier 모두 단명 쿠키로 set.

---

## 8. GET /api/auth/google/callback

Google OAuth 콜백 — 6번과 동일 구조 + PKCE verifier 사용.

**Query**: `code`, `state`
**Cookie**: `wb.oauth_state`, `wb.oauth_verifier`

**Response**: 302 `/` (Set-Cookie sid) / 400 (오류)

**서버 동작**:
1. state 검증
2. arctic으로 code + verifier → ID token 교환
3. ID token 파싱하여 `sub`, `email`, `email_verified`, `name`/`given_name` 추출
4. `resolveOAuthLogin` 호출
5. 세션 발급 → 302

---

## WebSocket / Socket.io 인증 (contract)

본 spec은 새로운 ws/socket.io 메시지를 추가하지 않는다. 기존 메시지(001-collab-canvas의 socket-events.ts)는 그대로 사용하되, **연결 시점에 세션 식별이 부착**된다.

| 경로 | 인증 처리 |
|---|---|
| y-websocket (`/yjs` 등) | HTTP upgrade에서 `wb.sid` 쿠키 파싱 → 세션 존재하면 `userId/displayName/source`, 없으면 게스트(`guestId/displayName=client-supplied`). 거부 없음 — 모두 입장 허용 (FR-018) |
| socket.io (`/socket.io`) | `io.use((socket, next) => { socket.data.auth = ...; next(); })` 미들웨어로 동일 처리 |

세션 데이터는 presence registry에 다음 형태로 전달:
```ts
type ParticipantIdentity =
  | { kind: 'auth';  userId: string;  displayName: string; source: 'local'|'github'|'google' }
  | { kind: 'guest'; guestId: string; displayName: string }
```

---

## 정리

| 메서드 | 경로 | 인증 | 성공 | 실패 |
|---|---|---|---|---|
| POST | /api/auth/signup | (없음) | 201 + cookie | 400 / 409 |
| POST | /api/auth/login | (없음) | 200 + cookie | 401 generic |
| POST | /api/auth/logout | session | 204 | 204 (멱등) |
| GET  | /api/auth/me | session | 200 | 401 |
| GET  | /api/auth/github | (없음) | 302 | — |
| GET  | /api/auth/github/callback | state cookie | 302 + cookie | 400 |
| GET  | /api/auth/google | (없음) | 302 | — |
| GET  | /api/auth/google/callback | state + verifier cookie | 302 + cookie | 400 |
