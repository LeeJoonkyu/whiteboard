---
description: "Task list for 002-email-social-login"
---

# Tasks: Email and Social Login

**Input**: Design documents from `specs/002-email-social-login/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: **MANDATORY per Constitution Principle III (Test-First, NON-NEGOTIABLE)** — 본 프로젝트는 template 기본값("Tests are OPTIONAL")을 헌법으로 override한다. 모든 user story phase는 테스트 태스크를 구현 태스크보다 먼저 배치하고, 테스트는 실패하는 것을 확인한 뒤에 구현을 진행한다.

**Organization**: User Story 단위로 그룹핑되어 각 스토리가 독립적으로 구현·테스트·릴리스 가능.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 다른 파일 + 직전 미완료 의존 없음 → 병렬 가능
- **[Story]**: US1=이메일 가입·로그인, US2=GitHub OAuth, US3=Google OAuth, US4=캔버스 표시명 계정 연계, US5=로그아웃·만료
- 모든 task에 정확한 파일 경로 포함

## Path Conventions

- **Web app** (Option 2): `backend/src/...`, `frontend/src/...`, `shared/protocol/...`, `infra/...`, `backend/tests/...`, `frontend/tests/...`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 의존성·환경 설정·디렉토리 뼈대.

- [X] T001 Add 백엔드 신규 dependencies in `backend/package.json` (`better-sqlite3`, `argon2`, `arctic`, `express-session`, `better-sqlite3-session-store`, `nanoid`) + devDependencies (`@types/better-sqlite3`, `@types/express-session`, `supertest`, `@types/supertest`) and run `npm install` to refresh lockfile
- [X] T002 [P] Create `backend/.env.example` with `SESSION_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_CALLBACK_BASE`, `AUTH_DB_PATH`, `SESSION_TTL_DAYS`, `NODE_ENV` (값은 placeholder) — and append `.env`, `data/*.db`, `data/*.db-journal` to `backend/.gitignore`
- [X] T003 [P] Create directory `backend/data/` with `backend/data/README.md` explaining "SQLite auth file at runtime; gitignored; volume-mounted in Docker"
- [X] T004 [P] Configure Vite dev proxy in `frontend/vite.config.ts` — `server.proxy['/api'] = { target: 'http://localhost:3001', changeOrigin: true, ws: false }` so frontend can call `/api/auth/*` in dev

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 모든 user story가 의존하는 공통 인프라 — DB 연결, 스키마, 세션, 공유 타입, 서버 wiring.

**⚠️ CRITICAL**: Phase 2 완료 전에는 어떤 US 작업도 시작할 수 없다.

- [X] T005 Create `backend/src/lib/db.ts` — open `better-sqlite3` connection at `process.env.AUTH_DB_PATH || './data/auth.db'`, execute `PRAGMA foreign_keys = ON`, export `getDb()` and `runMigrations(db)`
- [X] T006 Add SQL schema migration in `backend/src/lib/db.ts` (or `backend/src/lib/migrations.ts` if split) — `CREATE TABLE IF NOT EXISTS users (...)`, `CREATE TABLE IF NOT EXISTS auth_identities (...)`, indexes (`users_email_unique`, `auth_identities_provider_unique` partial, `auth_identities_user_idx`) per `data-model.md` SQLite 스키마 섹션
- [X] T007 [P] Create `shared/protocol/auth.ts` — TypeScript types `AuthUser`, `AuthSource`, `SignupRequest/Response`, `LoginRequest/Response`, `MeResponse`, `AuthErrorResponse`, `AuthErrorCode`, `ValidationDetails`, `OAuthFailureReason`, `ParticipantIdentity` per `contracts/auth-events.md`
- [X] T008 Create `backend/src/auth/store.ts` — `usersStore` (`findByEmail`, `findById`, `insert`, `updateDisplayName`), `identitiesStore` (`findByProvider`, `insert`, `listByUser`) using prepared statements; wrap multi-statement ops with `db.transaction()`
- [X] T009 Create `backend/src/auth/session.ts` — export `createSessionMiddleware()` (express-session with `wb.sid` cookie, `better-sqlite3-session-store`, HttpOnly, SameSite=Lax, Secure if production, maxAge = SESSION_TTL_DAYS × 86400000) and `attachSessionFromCookie(req): ParticipantIdentity` (parse cookie via `cookie` package, fallback to guest with `nanoid()` ID)
- [X] T010 Modify `backend/src/server.ts` — register session middleware before any route, mount `/api/auth` router (placeholder for now), pass `attachSessionFromCookie` into y-websocket upgrade handler and `io.use((socket, next) => { socket.data.identity = attachSessionFromCookie(socket.request); next(); })`
- [X] T011 Modify `backend/src/presence/` (existing presence module) — replace any nickname-only identity construction with the `ParticipantIdentity` from `socket.data.identity` / ws upgrade context; keep the same broadcast contract (no FE-visible message changes)
- [X] T012 [P] Create `frontend/src/auth/api.ts` — typed fetch wrappers (`signup`, `login`, `logout`, `me`) with `credentials: 'include'`, importing types from `shared/protocol/auth`
- [X] T013 [P] Create `frontend/src/auth/AuthContext.tsx` — React Context + `AuthProvider` + `useAuth()` hook; initial `me()` fetch on mount; expose `{ status: 'loading'|'authed'|'anon', user?: AuthUser, login(), signup(), logout(), refreshMe() }`
- [X] T014 Modify `frontend/src/App.tsx` — wrap tree with `AuthProvider`; phase machine: `loading` → (`authed` → existing canvas | `anon` → `login`/`signup`/`canvas-guest`); preserve existing nickname entry path for `canvas-guest`

**Checkpoint**: DB·세션·공유 타입·서버 wiring·FE auth context 완료 — 이제 US별 작업을 시작할 수 있다.

---

## Phase 3: User Story 1 - 이메일 회원가입 및 로그인 (Priority: P1) 🎯 MVP

**Goal**: 새 사용자가 이메일·비밀번호로 가입하고 같은 자격으로 로그인하여 인증된 사용자로 캔버스에 입장 (FR-001~FR-007, FR-012, FR-015~FR-017).

**Independent Test**: 새 브라우저에서 `alice@example.com`/`hunter2025`/`Alice`로 가입 → 자동 로그인 → 캔버스 입장. 로그아웃 → 같은 자격으로 재로그인 → 동일 displayName으로 입장. 잘못된 비밀번호는 generic 401.

### Tests for User Story 1 (write FIRST, ensure FAIL before implementation) ⚠️

- [ ] T015 [P] [US1] Write unit test `backend/tests/unit/password.test.ts` — argon2id hash → verify round-trip 통과, 잘못된 비밀번호 거부, 정책 검증(`enforcePolicy`): 8자 미만 거부, 숫자 없음 거부, 정상 통과
- [ ] T016 [P] [US1] Write integration test `backend/tests/integration/auth-routes.test.ts` (supertest) — `POST /api/auth/signup` (201, Set-Cookie), 중복 이메일 409, validation 400 / `POST /api/auth/login` 200 + 401 generic / `POST /api/auth/logout` 204 + cookie 만료 / `GET /api/auth/me` 200 + 401
- [ ] T017 [P] [US1] Write unit test `frontend/tests/unit/SignupPage.test.tsx` (Vitest + @testing-library/react) — 폼 유효성 즉시 피드백(이메일 형식, 비밀번호 정책, displayName 길이), 제출 시 `api.signup` mock 호출 검증
- [ ] T018 [P] [US1] Write unit test `frontend/tests/unit/LoginPage.test.tsx` — 잘못된 자격 응답 시 화면에 generic 메시지(`이메일 또는 비밀번호가 올바르지 않습니다`)만 표시, 어느 필드가 틀렸는지 추론 가능한 텍스트 없음
- [ ] T019 [US1] Write E2E test `frontend/tests/e2e/signup-login.spec.ts` (Playwright) — 시나리오: 가입 → 캔버스 진입 → 로그아웃 → 로그인 → 캔버스 재진입; 인증 후 우상단 표시명 = `Alice`

### Implementation for User Story 1

- [ ] T020 [US1] Implement `backend/src/auth/password.ts` — `hashPassword(plain)` (argon2id with `memoryCost: 19456, timeCost: 2, parallelism: 1`), `verifyPassword(hash, plain)`, `enforcePolicy(plain): { ok: true } | { ok: false, reason: 'must_be_at_least_8_chars_and_include_digit' }` — make T015 pass
- [ ] T021 [US1] Implement `backend/src/auth/routes.ts` handlers for local auth — `POST /signup` (validate → check duplicate → hash → transactional insert users+identities(local) → issue session → 201), `POST /login` (lookup → dummy-verify on miss → verify → issue session → 200 / 401 generic), `POST /logout` (`req.session.destroy` + clearCookie → 204), `GET /me` (read session → 200 / 401) — make T016 pass
- [ ] T022 [P] [US1] Implement `frontend/src/auth/SignupPage.tsx` — controlled form (email, displayName, password), inline policy hints, on submit call `api.signup`, on success route to canvas via AuthContext refresh — make T017 pass
- [ ] T023 [P] [US1] Implement `frontend/src/auth/LoginPage.tsx` — email + password form, generic error rendering, link to `/signup` and **"게스트로 입장"** link that triggers `canvas-guest` phase in App.tsx — make T018 pass
- [ ] T024 [US1] Wire login/signup pages into `frontend/src/App.tsx` phase routing (`anon` → choose login/signup/guest); on successful auth, AuthContext transitions to `authed` → render existing canvas with `user.displayName` as initial presence name — make T019 pass

**Checkpoint**: US1 단독 완성 — MVP 시연 가능 (`/speckit-analyze` 또는 부분 데모).

---

## Phase 4: User Story 2 - GitHub 계정으로 로그인 (Priority: P1)

**Goal**: 사용자가 "GitHub로 로그인" 버튼으로 GitHub 인증 후 인증된 사용자로 캔버스 입장 (FR-008, FR-010, FR-011, FR-019).

**Independent Test**: 비로그인 → "GitHub로 로그인" → GitHub 인증·승인 → 콜백 후 캔버스 진입. 두 번째 로그인 시 신규 계정이 아니라 동일 user_id로 인식. verified email이 기존 이메일 가입과 같으면 자동 병합되어 `/api/auth/me`가 같은 user를 반환.

### Tests for User Story 2 ⚠️

- [ ] T025 [P] [US2] Write unit test `backend/tests/unit/oauth.test.ts` — `startGitHubAuthorize()` returns redirect URL + sets `wb.oauth_state` cookie (httpOnly, short max-age); `consumeGitHubCallback({ code, state, cookie })` rejects on state mismatch, on missing cookie, on arctic error
- [ ] T026 [P] [US2] Write unit test `backend/tests/unit/merge.test.ts` — `resolveOAuthLogin`: 동일 (provider, providerUserId) 존재 시 같은 user_id 반환; verified email 일치 시 기존 user에 identity 추가; unverified email은 신규 user; provider email null인 경우 placeholder email로 신규 user 생성
- [ ] T027 [P] [US2] Write integration test `backend/tests/integration/oauth-github.test.ts` (supertest + nock/msw로 GitHub API mock) — `GET /api/auth/github` 302 + cookie / `GET /api/auth/github/callback` mock 정상 응답 시 302 `/` + Set-Cookie `wb.sid`, state mismatch 시 400, user denied 시 400
- [ ] T028 [US2] Write E2E test `frontend/tests/e2e/oauth-github.spec.ts` (Playwright with route-intercept mock for GitHub authorize+token+user APIs) — 버튼 클릭 → mock provider 콜백 → 캔버스 진입, 표시명 = mocked GitHub display name

### Implementation for User Story 2

- [ ] T029 [US2] Implement `backend/src/auth/oauth.ts` — initialize arctic `GitHub` client from env, export `startGitHubAuthorize(req, res)` (generate state, set `wb.oauth_state` cookie scoped to `/api/auth/github`, redirect 302) and `consumeGitHubCallback(req)` (verify state, exchange code via arctic, fetch `https://api.github.com/user` + `/user/emails` to pick primary verified email, return `{ providerUserId, email, emailVerified, displayName }`) — make T025 pass
- [ ] T030 [US2] Implement `backend/src/auth/merge.ts` — `resolveOAuthLogin({ provider, providerUserId, email, emailVerified, displayName })` per `data-model.md` 자동 병합 의사 코드: existing identity → user, verified+email-match → merge, otherwise → new user (placeholder email if missing); wrap in `db.transaction()` — make T026 pass
- [ ] T031 [US2] Add GitHub OAuth handlers to `backend/src/auth/routes.ts` — `GET /api/auth/github` → `startGitHubAuthorize`, `GET /api/auth/github/callback` → `consumeGitHubCallback` → `resolveOAuthLogin` → issue session (`req.session.regenerate` + set userId/displayName/source) → 302 `/`; 실패 시 400 with `oauth_failed` body — make T027 pass
- [ ] T032 [P] [US2] Implement `frontend/src/auth/OAuthButtons.tsx` (GitHub button only at this phase) — `<a href="/api/auth/github">` 또는 `<button onClick={() => window.location.assign('/api/auth/github')}>`; include in `LoginPage.tsx` — make T028 pass

**Checkpoint**: US1 + US2 모두 단독 테스트 가능.

---

## Phase 5: User Story 3 - Google 계정으로 로그인 (Priority: P1)

**Goal**: 사용자가 "Google로 로그인" 버튼으로 Google OIDC 인증 후 인증된 사용자로 캔버스 입장 (FR-009, FR-010, FR-011, FR-019).

**Independent Test**: 비로그인 → "Google로 로그인" → 인증 → 콜백 → 캔버스 진입; 재로그인 시 동일 user_id; verified email 자동 병합 동작 동일.

### Tests for User Story 3 ⚠️

- [ ] T033 [P] [US3] Extend `backend/tests/unit/oauth.test.ts` — `startGoogleAuthorize` returns Google authorize URL + sets both `wb.oauth_state` and `wb.oauth_verifier` cookies (PKCE); `consumeGoogleCallback` verifies state + uses verifier to exchange code, parses ID token claims (`sub`, `email`, `email_verified`, `name`)
- [ ] T034 [P] [US3] Write integration test `backend/tests/integration/oauth-google.test.ts` (mock Google authorize, token endpoints, JWKS) — start 302 + 2 cookies; callback 성공 302 `/` + `wb.sid`; state mismatch 400; verifier missing 400
- [ ] T035 [US3] Write E2E test `frontend/tests/e2e/oauth-google.spec.ts` (Playwright with mocked Google endpoints) — 버튼 클릭 → mock callback → 캔버스 진입, 표시명 = mocked Google name

### Implementation for User Story 3

- [ ] T036 [US3] Extend `backend/src/auth/oauth.ts` — initialize arctic `Google` client from env, export `startGoogleAuthorize` (generate state + code_verifier, set both cookies scoped to `/api/auth/google`) and `consumeGoogleCallback` (exchange with verifier, parse ID token, return `{ providerUserId, email, emailVerified, displayName }`) — make T033 pass
- [ ] T037 [US3] Add Google OAuth handlers to `backend/src/auth/routes.ts` — `GET /api/auth/google` and `GET /api/auth/google/callback` mirroring T031 but routed through Google client and `resolveOAuthLogin` with provider `'google'` — make T034 pass
- [ ] T038 [US3] Extend `frontend/src/auth/OAuthButtons.tsx` to render the Google button (`href="/api/auth/google"`) alongside GitHub; ensure both appear in `LoginPage.tsx` and `SignupPage.tsx` — make T035 pass

**Checkpoint**: US1, US2, US3 모두 단독 동작 — 핵심 인증 3경로 완성.

---

## Phase 6: User Story 4 - 캔버스 표시명이 계정과 연계 (Priority: P2)

**Goal**: 인증된 사용자의 캔버스 내 표시 이름이 계정 정보로 자동 채워지고, 입장 시 수정 가능 (FR-015, FR-016).

**Independent Test**: 가입/로그인 직후 캔버스 입장 시 닉네임 입력란이 계정 displayName으로 미리 채워져 있음. 다른 사용자 화면에서 본인 커서 위 닉네임이 그 값으로 표시됨. 닉네임 수정 시 다른 화면에도 즉시 반영.

### Tests for User Story 4 ⚠️

- [ ] T039 [P] [US4] Write integration test `backend/tests/integration/ws-auth.test.ts` — y-websocket upgrade 요청에 `wb.sid` 쿠키 있을 때 server-side presence record가 `{ kind: 'auth', userId, displayName, source }` 형태이고, 쿠키 없을 때 `{ kind: 'guest', guestId, displayName }` 형태인지 검증 (presence registry 노출 헬퍼로 inspect)
- [ ] T040 [US4] Write E2E test `frontend/tests/e2e/displayname-linkage.spec.ts` — 가입 후 캔버스 진입 → 닉네임 표시 = 가입 displayName; UI에서 닉네임 변경 → 두 번째 브라우저 탭에서 변경된 닉네임이 보이는지 확인

### Implementation for User Story 4

- [ ] T041 [US4] Modify `backend/src/presence/` (cursor/nickname registry) — emit presence join/update events using `ParticipantIdentity` from `socket.data.identity`; userId(auth) 또는 guestId(guest)를 안정 식별자로 사용; 표시명 변경 메시지는 인증·게스트 모두 동일 형태로 브로드캐스트 (기존 메시지 스키마 유지)
- [ ] T042 [US4] Modify `frontend/src/canvas/` and/or `frontend/src/presence/` — nickname 초기값을 `useAuth().user?.displayName ?? <게스트 nickname entry 값>`으로 설정; presence layer 컴포넌트에 prop로 전달
- [ ] T043 [US4] Modify `frontend/src/App.tsx` `canvas-auth` 경로 — 첫 진입 시 nickname 확인 미니 step (prefilled, edit 가능) 후 캔버스 표시; 변경 값은 AuthContext에 즉시 반영하지 않고(이메일 가입 displayName과 분리) presence layer에만 전달

**Checkpoint**: 인증 사용자도 캔버스에서 자신의 신원으로 표시·수정 가능.

---

## Phase 7: User Story 5 - 로그아웃 및 세션 만료 (Priority: P3)

**Goal**: 사용자가 명시적으로 로그아웃하거나 7일 비활성 후 자동 만료되어 재인증 요구 (FR-013, FR-014).

**Independent Test**: 캔버스 → 로그아웃 → 보호 경로 재방문 시 로그인 화면. 세션 TTL을 짧게 설정 후 재접속하면 만료되어 재로그인 요구.

### Tests for User Story 5 ⚠️

- [ ] T044 [P] [US5] Write unit test `backend/tests/unit/session.test.ts` — 세션 만료 경계값: `now - lastSeenAt > ttl`이면 `null` (expired), `<= ttl`이면 valid; rolling 갱신 동작; `req.session.destroy()`로 store에서 행 삭제 확인
- [ ] T045 [P] [US5] Extend `backend/tests/integration/auth-routes.test.ts` (or new `logout.test.ts`) — 로그인 → `/me` 200 → `POST /logout` 204 → `/me` 401 + 쿠키 만료 헤더; 멱등성(비인증 logout도 204)
- [ ] T046 [US5] Write E2E test `frontend/tests/e2e/logout.spec.ts` — 로그인 → 캔버스 → 로그아웃 버튼 → 로그인 페이지로 이동; 직접 캔버스 URL 재방문 → 로그인 페이지

### Implementation for User Story 5

- [ ] T047 [US5] Add 로그아웃 버튼 to `frontend/src/canvas/` (또는 공통 헤더 컴포넌트) — `useAuth().user`가 있을 때만 표시, 클릭 시 `api.logout()` → AuthContext refresh → phase `anon`으로 전환 — make T046 pass
- [ ] T048 [US5] Extend `frontend/src/auth/AuthContext.tsx` — `logout()` 메서드 구현; 모든 `api.*` 호출에서 401 응답 시 `status: 'anon'`으로 전환하고 사용자에게 보호 경로 차단; 세션 만료 자동 감지 — make T044/T045 시나리오 만족

**Checkpoint**: 5개 user story 모두 단독 동작.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: 운영·문서·인프라 정리 및 SC 검증.

- [ ] T049 [P] Polish `backend/.env.example` — 각 변수에 주석으로 용도·기본값·생성 명령 추가 (예: `# SESSION_SECRET: openssl rand -hex 32`)
- [ ] T050 [P] Modify `infra/docker-compose.yml` — backend 서비스에 `env_file: ../backend/.env` 추가, `volumes: ['../backend/data:/app/data']` 추가, `environment.OAUTH_CALLBACK_BASE` 노출
- [ ] T051 [P] Modify `infra/backend.Dockerfile` — `RUN mkdir -p /app/data` 추가 (volume mount point), 컨테이너 사용자 권한 확인, native modules (better-sqlite3, argon2) 빌드를 위한 `apk add --no-cache python3 make g++` (alpine 베이스 가정)
- [ ] T052 [P] Verify `CLAUDE.md` Active plan 및 스택 한 줄이 최신 상태인지 확인 (이전 단계에서 갱신됨 — re-check)
- [ ] T053 Run `quickstart.md` 5-A ~ 5-G 시나리오 수동 통과 (signup/login, logout, GitHub OAuth, Google OAuth, 자동 병합, 게스트 입장, 세션 만료) 후 결과 메모를 `specs/002-email-social-login/quickstart-runlog.md`에 1회용 기록
- [ ] T054 Security review for SC-004 in `backend/src/auth/routes.ts` and `backend/src/auth/password.ts` — 로그인 실패 응답 본문·헤더·상태 코드가 이메일 미존재 vs 비밀번호 불일치에 대해 100% 동일하고 평균 응답 시간 차이가 측정 불가능한 수준(dummy argon2 verify로 정렬)인지 확인; 결과를 `specs/002-email-social-login/security-runlog.md`에 기록

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: 의존 없음 — 즉시 시작
- **Phase 2 (Foundational)**: Phase 1 완료 후 — 모든 user story를 차단
- **Phase 3 (US1, P1)**: Phase 2 완료 후 — MVP
- **Phase 4 (US2, P1)**: Phase 2 완료 후 — Phase 3과 병렬 가능
- **Phase 5 (US3, P1)**: Phase 2 완료 후 — Phase 3·4와 병렬 가능
- **Phase 6 (US4, P2)**: Phase 2 완료 후 (그리고 US1~US3 중 최소 하나 — 캔버스 진입 경로가 있어야 검증 가능)
- **Phase 7 (US5, P3)**: Phase 3(US1) 완료 후 — 로그인 경로가 있어야 로그아웃 의미
- **Phase 8 (Polish)**: 적용하려는 user story 완료 후

### Within Each User Story (Test-First, 헌법 III)

- Tests (T015~T019, T025~T028, ...) MUST FAIL before 구현 시작
- Backend models/services → routes → frontend pages → wiring 순서
- Story 완료 후 다음 priority로 이동

### Parallel Opportunities

- **Setup**: T002, T003, T004 모두 [P]
- **Foundational**: T007 (shared types), T012 (FE api), T013 (FE context)는 [P] — 단 T005~T006은 sequential (같은 db.ts), T008~T011은 backend 핵심 wiring으로 sequential
- **US1 tests**: T015, T016, T017, T018 모두 [P] (서로 다른 파일)
- **US1 impl**: T022, T023은 [P] (다른 frontend 파일)
- **US2 tests**: T025, T026, T027 모두 [P]
- **US3 tests**: T033, T034 [P]
- **US별 작업 자체도 Phase 2 후에는 병렬 (US1/US2/US3는 모두 P1)** — 팀이 있으면 3개 동시 진행 가능
- **Polish**: T049, T050, T051, T052 모두 [P]

---

## Parallel Example: User Story 1

```bash
# 1) 테스트 4개를 동시에 작성 (각각 다른 파일)
Task: "Write unit test backend/tests/unit/password.test.ts"
Task: "Write integration test backend/tests/integration/auth-routes.test.ts"
Task: "Write unit test frontend/tests/unit/SignupPage.test.tsx"
Task: "Write unit test frontend/tests/unit/LoginPage.test.tsx"

# 2) 테스트 실패 확인 후 구현
Task: "Implement backend/src/auth/password.ts"  # T020
Task: "Implement backend/src/auth/routes.ts (local handlers)"  # T021

# 3) FE 페이지 2개 병렬
Task: "Implement frontend/src/auth/SignupPage.tsx"  # T022
Task: "Implement frontend/src/auth/LoginPage.tsx"   # T023

# 4) App 라우팅 wiring (sequential — App.tsx 단일 파일)
Task: "Wire login/signup into frontend/src/App.tsx"  # T024
```

---

## Implementation Strategy

### MVP First (User Story 1 only)

1. Phase 1 (T001~T004)
2. Phase 2 (T005~T014) — **CRITICAL**: 이 phase 완료 전 어떤 US도 시작 금지
3. Phase 3 (T015~T024) — US1 단독 완성
4. **STOP & VALIDATE**: `quickstart.md` 5-A, 5-B, 5-F 수동 통과 (이메일 가입·로그인, 게스트 입장)
5. 시연 가능 = MVP

### Incremental Delivery

1. MVP (US1) 시연 후 → US2 (Phase 4) 추가 → 5-C 시연 → 릴리스
2. US3 (Phase 5) 추가 → 5-D 시연 → 릴리스
3. US4 (Phase 6) 추가 → 표시명 연계 시연 → 릴리스
4. US5 (Phase 7) 추가 → 5-E, 5-G 시연 → 릴리스
5. Phase 8 (Polish) — Docker compose, .env 정리, 보안 점검

### Parallel Team Strategy

Phase 2 완료 후:
- Dev A: Phase 3 (US1) + Phase 7 (US5는 US1 의존이므로 순차)
- Dev B: Phase 4 (US2)
- Dev C: Phase 5 (US3)
- Phase 6 (US4)은 위 셋 중 하나 완료 후 누구든 시작 가능
- Polish는 모두 완료 후 1인이 정리

---

## Notes

- `[P]` = 다른 파일 + 미완료 의존 없음
- `[USx]` = 해당 user story 추적용 (Phase 3~7만)
- **Test-First는 헌법 III에 의해 NON-NEGOTIABLE** — 모든 user story phase는 테스트 작성 → 테스트 실패 확인 → 구현 → 테스트 통과 순서
- 각 user story는 단독 완료·테스트·릴리스 가능해야 함
- 동일 파일 충돌 회피 (예: `routes.ts`는 US1·US2·US3에서 모두 수정되므로 sequential, `oauth.ts`는 US2·US3에서 모두 수정되므로 sequential)
- 각 task 또는 논리 그룹 후 커밋 권장 (git 확장은 제거되어 자동 커밋 없음 — 수동으로 진행)
- Checkpoint에서 멈춰 user story 단독 검증 후 다음 단계 진행
