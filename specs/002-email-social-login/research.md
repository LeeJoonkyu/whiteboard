# Research: Email and Social Login

**Phase**: 0 — Outline & Research
**Date**: 2026-05-21
**Plan**: [plan.md](./plan.md)

본 문서는 spec과 plan에서 정해야 했던 기술 선택 5개를 Decision / Rationale / Alternatives Considered 형식으로 기록한다. 모든 결정은 헌법 v1.1.0(특히 V — 검증된 라이브러리 허용)과 spec FR-001~FR-019를 만족한다.

---

## 1. OAuth 클라이언트 라이브러리

**Decision**: `arctic` (https://arctic.js.org)

**Rationale**:
- GitHub OAuth 2.0과 Google OAuth 2.0(OIDC) 모두 단일 API로 지원
- state 파라미터, PKCE, code 교환을 내장 → 자체 구현 시 발생 가능한 timing/replay 공격을 라이브러리 수준에서 방어 (FR-011)
- TypeScript 네이티브, 의존성 최소 (~50 KB), peer dep 없음
- 인증 프레임워크가 아닌 OAuth-only 도구 → 헌법 V의 "단순한 구현" 원칙과 부합 (Passport처럼 strategy 추상화를 강제하지 않음)
- 같은 저자(Lucia)의 Lucia Auth와 분리되어 있어, 우리는 OAuth 부분만 채택하고 세션은 별도 선택(express-session)할 수 있음

**Alternatives Considered**:
- **Passport.js + passport-github2 + passport-google-oauth20**: 가장 보편적이지만 strategy/middleware 추상화가 무겁고, ESM/TS 호환성이 떨어진다. 단일 캔버스 학습 프로젝트에는 과한 추상화 (헌법 V YAGNI 위반 가능).
- **openid-client (panva)**: OIDC 표준 라이브러리 — Google은 OK이지만 GitHub은 OIDC를 표준으로 제공하지 않아 두 provider를 동일 API로 다루기 어려움.
- **자체 구현 (fetch + crypto.randomBytes)**: 코드 30~50줄로 가능하지만 state CSRF 방어, redirect_uri 검증, error 응답 정규화를 직접 구현해야 함 → 헌법 III(Test-First)·V("자체 crypto/보안 구현 지양") 모두에 부담. 학습 가치는 있지만 본 spec 범위 밖.

---

## 2. 비밀번호 해시 알고리즘

**Decision**: `argon2` npm 패키지의 `argon2id` 변종

**파라미터**:
- `memoryCost: 19456` (19 MiB) — OWASP 2023 권장 (`m=19456, t=2, p=1`)
- `timeCost: 2`
- `parallelism: 1`
- `hashLength: 32`

**Rationale**:
- OWASP Password Storage Cheat Sheet (2024) 1순위 권장 알고리즘
- Memory-hard → GPU/ASIC 공격 저항 (bcrypt는 메모리 hard 아님)
- 솔트 자동 생성·내장 (해시 문자열 포맷에 포함)
- FR-003 (평문 저장 금지) + FR-004 (정책 강제) 충족 가능
- Node 18+에서 native 바인딩 안정적 (사전 빌드 바이너리 제공)

**Alternatives Considered**:
- **bcrypt (`bcryptjs` 또는 `bcrypt`)**: 여전히 광범위 사용되지만 메모리 hard 아님 — GPU/ASIC 공격에 상대적으로 취약. 2024 기준 신규 시스템에서는 argon2id가 권장.
- **scrypt (Node 내장)**: 메모리 hard이지만 파라미터 튜닝 가이드가 모호하고 argon2id 대비 분석/구현 자료 적음.
- **PBKDF2 (Node 내장)**: NIST 표준이지만 메모리 hard 아님 → GPU 공격 취약.

---

## 3. 영속 저장소

**Decision**: SQLite via `better-sqlite3` (sync API)

**파일 위치**: `backend/data/auth.db` (gitignore, 컨테이너 볼륨 마운트)

**Rationale**:
- spec Q1 답변 = "파일 영속화(외부 DB 서버 없음)"에 정확히 부합
- sync API → 백엔드의 비동기 복잡도 ↓, 단순한 prepared statement 패턴
- 단일 파일 → 운영·백업·로컬 개발 모두 단순
- ~1k 사용자 규모(학습/데모)에서 성능·동시성 모두 충분
- 의존성 트리 작음, Node 네이티브 빌드 안정적

**Alternatives Considered**:
- **lowdb / nedb / 평문 JSON**: 동시 쓰기 안전성 약함. 트랜잭션·UNIQUE 제약·인덱스 없음 → FR-005(중복 이메일 거부) 구현 시 race condition.
- **Prisma + SQLite**: 마이그레이션·쿼리 빌더는 강력하지만 학습 프로젝트에 과한 추상화. CLI/스키마/마이그레이션 파일 추가 부담 (헌법 V).
- **PostgreSQL/MongoDB(외부 DB)**: spec Q1에서 사용자가 명시적으로 거절한 옵션 C.
- **`sqlite3` (async)**: 콜백 또는 promise 래퍼 필요 → better-sqlite3 sync API보다 코드 복잡.

---

## 4. 세션 메커니즘

**Decision**: server-side session cookie — `express-session` + `better-sqlite3-session-store`

**쿠키 속성**:
- `httpOnly: true`
- `secure: true` (production) / `false` (dev over http)
- `sameSite: 'lax'`
- `maxAge: 7 * 24 * 60 * 60 * 1000` (7일, FR-014)
- `path: '/'`

**Rationale**:
- 로그아웃·만료·관리자 강제 종료를 backend에서 즉시 무효화 가능 (FR-013, FR-014) — JWT는 무효화하려면 별도 blacklist 필요
- 헌법 IV(권위적 상태)에 부합 — 클라이언트는 세션 ID만 가지고, 전체 세션 상태는 backend가 단일 소스
- 동일 쿠키를 HTTP / y-websocket / socket.io 업그레이드 모두에서 재사용 가능 → presence와 일관된 신원 (FR-012)
- `express-session` API는 안정적이고 보안 권장사항 기본 적용
- 세션 저장소를 SQLite에 통합 → 운영 컴포넌트 1개로 통일

**Alternatives Considered**:
- **JWT (jsonwebtoken)**: stateless의 이점은 단일 인스턴스 학습 프로젝트에 의미 없음. 무효화·만료 갱신·회전이 복잡해 보안 표면적 증가.
- **`cookie-session` (Express)**: 세션 데이터를 쿠키 자체에 저장 → 크기 제한, 무효화 어려움.
- **Lucia Auth (full framework)**: arctic과 같은 저자의 풀스택 인증 프레임워크. 강력하지만 학습 가치 측면에서 더 적은 마법을 원함 → express-session + 직접 통합 선택.

---

## 5. WebSocket / Socket.io 인증 통합

**Decision**: backend의 HTTP upgrade 핸들러에서 `req.headers.cookie`를 파싱 → `express-session` 미들웨어를 재사용해 세션 검증 → 세션이 유효하면 `{ userId, displayName, isGuest: false }` 부착, 없으면 게스트로 처리 (`{ guestId: nanoid(), displayName: <닉네임 입력값>, isGuest: true }`).

**구현 위치**:
- `backend/src/auth/session.ts`에 `attachSessionFromCookie(req)` 헬퍼 노출
- `backend/src/server.ts`의 y-websocket upgrade 콜백과 socket.io `io.use(middleware)` 양쪽에서 호출

**Rationale**:
- 단일 신원 모델 — HTTP·ws·socket.io 모두 동일 세션 = 동일 사용자 (헌법 IV)
- 별도 토큰 발급 불필요 → 클라이언트 코드 단순 (쿠키는 브라우저가 자동 부착)
- 게스트(spec Q2 답변 = "병행")를 같은 코드 경로에서 처리 → presence/캔버스가 사용자 유형 무관하게 동작
- 세션 검증 실패 시 ws 업그레이드는 거부하지 않고 게스트로 진행 — FR-018 정책

**Alternatives Considered**:
- **별도 WebSocket 인증 토큰**: 로그인 후 단명 토큰 발급 → ws 핸들셰이크에서 검증. 코드·상태 추가 부담. 학습 프로젝트에서 가치 없음.
- **JWT를 query string으로 전달**: URL 로그/리퍼러 노출 위험. 권장되지 않음.
- **WebSocket 인증을 생략하고 게스트로만 처리**: 인증 사용자의 표시명·식별이 캔버스에서 동작하지 않음 → FR-012/FR-015 위반.

---

## 정리

| 영역 | 결정 | 헌법 / FR 매핑 |
|---|---|---|
| OAuth | arctic | FR-008, FR-009, FR-011 / 헌법 V |
| 비밀번호 해시 | argon2id (OWASP 권장 파라미터) | FR-003, FR-004 / 헌법 V |
| 영속 저장 | better-sqlite3 (`backend/data/auth.db`) | FR-017 / 헌법 V, Technology Constraints |
| 세션 | express-session + better-sqlite3-session-store, HttpOnly cookie | FR-012, FR-013, FR-014 / 헌법 IV, V |
| WS 인증 | 쿠키 파싱 후 express-session 검증을 ws/socket.io upgrade에서 재사용 | FR-012, FR-018 / 헌법 IV |

**모든 NEEDS CLARIFICATION 해소 완료.** Phase 1(data-model, contracts, quickstart)로 진행.
