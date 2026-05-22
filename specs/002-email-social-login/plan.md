# Implementation Plan: Email and Social Login

**Branch**: `002-email-social-login` *(spec directory; no git branch — git extension removed)* | **Date**: 2026-05-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-email-social-login/spec.md`

## Summary

기존 협업 화이트보드(`specs/001-collab-canvas`)에 이메일 회원가입/로그인 + GitHub/Google OAuth 2.0 소셜 로그인을 추가한다. 인증된 사용자는 영속된 계정 표시명으로 캔버스에 입장하고, 비로그인 게스트는 기존 닉네임 입장 흐름을 그대로 사용한다(병행). 같은 이메일은 verified email인 경우에 한해 자동 단일 계정으로 병합된다. 사용자 계정·OAuth 연결·세션은 단일 SQLite 파일에 영속되며, 캔버스 콘텐츠는 기존 in-memory 정책을 유지한다. 인증은 server-side session cookie(HttpOnly, SameSite=Lax)로 통합되고, 같은 쿠키가 HTTP/y-websocket/socket.io 모두에 적용된다.

## Technical Context

**Language/Version**: TypeScript 5.x (프론트엔드 + 백엔드 공통, 기존 스택 유지)

**Primary Dependencies**:

- 백엔드 신규:
  - `better-sqlite3` — 단일 파일 SQLite, sync API (사용자/식별/세션 영속화)
  - `argon2` — 비밀번호 단방향 해시 (argon2id)
  - `arctic` — GitHub/Google OAuth 2.0 Authorization Code 플로우 (state·PKCE 내장)
  - `express-session` + `better-sqlite3-session-store` — 서버 측 세션 쿠키 및 세션 저장소
- 백엔드 기존: Express(라우터/미들웨어), `y-websocket`, `socket.io`
- 프론트엔드: React 18 + Vite (기존). 신규 npm 의존성 없음 — 라우팅은 `App.tsx` 조건부 렌더링 패턴 유지(헌법 V YAGNI)

**Storage**:

- 사용자 계정·OAuth 식별자·세션 → SQLite 파일 `backend/data/auth.db` (gitignore)
- 캔버스 Y.Doc → 기존대로 백엔드 프로세스 in-memory (FR-016 of 001-collab-canvas 유지)

**Testing**: Vitest(BE 단위 — 비밀번호 해시, OAuth state, 세션 만료, 자동 병합 로직 / FE 단위 — 폼 유효성, AuthContext), Playwright(E2E — 가입→로그인→캔버스, GitHub OAuth mock, 게스트 입장, 로그아웃, 세션 만료)

**Target Platform**: 데스크톱 브라우저(Chrome/Firefox/Edge 최신), Linux 컨테이너 런타임(Docker) — 기존과 동일

**Project Type**: Web app (frontend + backend 분리 — Option 2, 기존 구조 확장)

**Performance Goals**:

- 신규 회원가입 평균 ≤2분 (SC-001)
- OAuth 정상 경로 버튼 클릭 → 캔버스 입장 ≤10초 (SC-002)
- 이메일 로그인 시스템 내부 실패율 <1% (SC-003)
- OAuth 재로그인 시 기존 계정 인식률 100% (SC-005)

**Constraints**:

- 비밀번호는 평문 저장 금지, argon2id 단방향 해시만 (FR-003)
- 로그인 실패 메시지는 필드 식별 정보 미노출(FR-007, SC-004)
- OAuth state 파라미터 필수(FR-011) — CSRF/리플레이 방어
- 세션 쿠키는 HttpOnly + Secure(프로덕션) + SameSite=Lax
- 영속화는 인증 데이터에 한정 — 캔버스 상태는 in-memory 유지
- 헌법 I~V 준수 (특히 FE/BE 책임 분리, Test-First, 권위적 세션 발급/검증)
- OAuth Client ID/Secret/Redirect URI는 환경 변수로만 주입(코드 하드코딩 금지)

**Scale/Scope**:

- 본 spec 도입으로 사용자 계정 수 ~1k까지 단일 SQLite 파일로 충분 (학습/데모 규모)
- 동시 인증 세션 수 ~100
- 동시 OAuth 콜백 처리 ~10/sec (피크)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

본 plan은 Constitution v1.1.0(2026-05-21)을 기준으로 한다.

| 원칙 | 상태 | 근거 |
|---|---|---|
| **I. Strict FE/BE Separation** | ✅ Pass | 비밀번호 해시(argon2)·OAuth 토큰 교환·세션 검증은 모두 backend에서만 수행. 프론트엔드는 로그인/회원가입 UI와 `fetch('/api/auth/*')` 호출만 담당. WebSocket(y-websocket, socket.io) 인증 정보도 backend에서 쿠키 파싱으로 부착. FE→BE 직접 함수 호출 경로 없음. |
| **II. Modularity** | ✅ Pass | 신규 모듈 분리: `backend/src/auth/` (routes, password, oauth, session, store, merge), `frontend/src/auth/` (AuthContext, LoginPage, SignupPage, OAuthButtons, api). 모듈 간 결합은 명시적 인터페이스(라우트, contracts/http-api.md). 기존 `canvas/`, `presence/`, `tools/`, `net/` 모듈은 미수정. 200줄 룰 적용. |
| **III. Test-First (NON-NEGOTIABLE)** | ✅ Pass | 모든 신규 함수는 Vitest 테스트 선행 후 구현. argon2 round-trip, OAuth state cookie roundtrip(mock provider), 세션 만료 경계값, 자동 병합 로직(verified vs unverified email), 폼 유효성을 단위 테스트로 커버. 5개 User Story 모두 Playwright E2E 시나리오 존재. |
| **IV. Authoritative Real-Time State** | ✅ Pass | 세션은 backend가 발급(`express-session`)하고 backend가 검증. y-websocket 업그레이드와 socket.io 핸들셰이크 모두 동일 쿠키 검증을 거쳐 `userId`/`displayName`/`isGuest`를 부착. 캔버스 Y.Doc 권위 소스 모델 변경 없음. |
| **V. Progressive Simplicity (v1.1.0)** | ✅ Pass | 자체 crypto·OAuth·세션 알고리즘 미구현. 검증된 라이브러리만 채택: `argon2`(OWASP 권장), `better-sqlite3`(단일 파일·sync), `arctic`(minimal OAuth, ~1k LOC), `express-session`(Node 표준). JWT 대신 단순 server-side cookie 선택. react-router 미도입 — 기존 `App.tsx` 조건부 렌더링 재사용. |

**Initial gate: PASS.** Phase 0 진행 가능.

**Technology Constraints — 영속화 도입 acknowledgement**

헌법 Technology & Real-Time Constraints는 "백엔드 상태는 인메모리로 시작한다. 영속화 도입은 구체적 요구사항이 생긴 후 결정한다"로 규정. spec FR-017이 사용자 계정의 영속 보존을 명시적 요구사항으로 정의한 것이 그 "구체적 요구사항"에 해당. 캔버스 상태(Y.Doc)는 여전히 in-memory를 유지하며, SQLite는 인증 데이터 한정으로 도입한다(완전 영속화로의 일반화 아님).

## Project Structure

### Documentation (this feature)

```text
specs/002-email-social-login/
├── spec.md                  # Feature specification
├── plan.md                  # This file
├── research.md              # Phase 0 — 5개 기술 결정
├── data-model.md            # Phase 1 — SQLite 스키마, 상태 전이, 검증 규칙
├── contracts/               # Phase 1
│   ├── http-api.md          # /api/auth/* REST 엔드포인트 8개 스키마
│   └── auth-events.md       # shared/protocol/auth.ts 공유 타입
├── quickstart.md            # Phase 1 — 로컬 실행/OAuth 등록/Docker 가이드
├── checklists/
│   └── requirements.md      # /speckit-specify 산출물
└── tasks.md                 # Phase 2 (/speckit-tasks가 생성)
```

### Source Code (repository root: `day04/whiteboard/`)

```text
backend/
├── data/                         # NEW — SQLite 파일 보관 (gitignore)
│   └── auth.db                   # 런타임에 자동 생성
├── src/
│   ├── server.ts                 # MODIFY — express-session 미들웨어, /api/auth 마운트, ws/socket.io 업그레이드 시 세션 검증
│   ├── auth/                     # NEW
│   │   ├── routes.ts             # POST /signup, /login, /logout · GET /me, /github, /github/callback, /google, /google/callback
│   │   ├── password.ts           # argon2id hash/verify, 정책 검증
│   │   ├── oauth.ts              # arctic 기반 GitHub/Google 클라이언트 + state 쿠키
│   │   ├── session.ts            # express-session 설정, ws/socket.io용 cookie 세션 파싱 헬퍼
│   │   ├── store.ts              # users / auth_identities / sessions CRUD (better-sqlite3 prepared statements)
│   │   └── merge.ts              # 자동 병합 로직 (verified email 가드)
│   ├── lib/
│   │   └── db.ts                 # NEW — better-sqlite3 연결 + 마이그레이션 실행
│   ├── presence/                 # EXISTING — userId/displayName/isGuest 주입 받아 사용
│   ├── yjs/                      # EXISTING — 미수정
│   └── types/                    # EXISTING
└── tests/
    ├── unit/
    │   ├── password.test.ts      # NEW
    │   ├── oauth.test.ts         # NEW
    │   ├── merge.test.ts         # NEW
    │   └── session.test.ts       # NEW
    └── integration/
        ├── auth-routes.test.ts   # NEW — supertest 기반
        └── ws-auth.test.ts       # NEW — 세션 쿠키 있는/없는 ws upgrade

frontend/
├── src/
│   ├── App.tsx                   # MODIFY — phase: 'loading'|'login'|'signup'|'canvas-auth'|'canvas-guest'
│   ├── auth/                     # NEW
│   │   ├── AuthContext.tsx       # 세션 상태 + useAuth() 훅
│   │   ├── LoginPage.tsx         # 이메일 폼 + OAuth 버튼 + "게스트 입장"
│   │   ├── SignupPage.tsx        # 이메일/표시명/비밀번호 폼 + 정책 안내
│   │   ├── OAuthButtons.tsx      # GitHub/Google 버튼 (window.location 리다이렉트)
│   │   └── api.ts                # fetch 래퍼: signup, login, logout, me
│   ├── ui/                       # EXISTING — 닉네임 입력은 게스트 경로에서 재사용
│   ├── canvas/                   # EXISTING — 미수정
│   ├── presence/                 # EXISTING — 미수정
│   ├── tools/                    # EXISTING — 미수정
│   └── net/                      # EXISTING — 미수정 (쿠키는 브라우저가 자동 부착)
└── tests/
    ├── unit/
    │   ├── LoginPage.test.tsx    # NEW
    │   ├── SignupPage.test.tsx   # NEW
    │   └── AuthContext.test.tsx  # NEW
    └── e2e/
        ├── signup-login.spec.ts  # NEW
        ├── oauth-github.spec.ts  # NEW — mock provider
        ├── guest-entry.spec.ts   # NEW — 비로그인 닉네임 입장 (회귀)
        └── logout.spec.ts        # NEW

shared/
└── protocol/
    ├── socket-events.ts          # EXISTING — 미수정
    ├── yjs-doc.ts                # EXISTING — 미수정
    └── auth.ts                   # NEW — request/response payload 타입, 에러 코드 enum

infra/
├── backend.Dockerfile            # MODIFY — `VOLUME ["/app/data"]` 또는 compose 마운트
├── frontend.Dockerfile           # 미수정
└── docker-compose.yml            # MODIFY — backend 서비스에 `volumes: ./backend/data:/app/data` + 인증 환경변수

.env.example                      # NEW or MODIFY (backend/)
.gitignore                        # MODIFY — `backend/data/*.db` 추가
```

**Structure Decision**: 001-collab-canvas에서 채택한 Option 2(Web application: frontend + backend split)를 그대로 확장. 신규 `backend/src/auth/`와 `frontend/src/auth/` 모듈을 격리해 캔버스 코드 무영향을 보장한다. SQLite 파일은 backend 컨테이너에 별도 볼륨으로 마운트해 컨테이너 재시작 시 계정이 유지된다. `shared/protocol/auth.ts`는 기존 `socket-events.ts`/`yjs-doc.ts` 패턴 그대로 양쪽이 import.

## Post-Design Constitution Check (after Phase 1)

| 원칙 | 재검토 | 비고 |
|---|---|---|
| I. FE/BE Separation | ✅ | `shared/protocol/auth.ts`만 양쪽이 import. 비밀번호 비교·OAuth 토큰 교환·세션 발급은 backend 단독. FE는 fetch 호출과 form UI만. |
| II. Modularity | ✅ | data-model.md / contracts/http-api.md / contracts/auth-events.md 가 모듈 경계의 명시적 인터페이스. auth 모듈 하위 6개 파일 모두 단일 책임. |
| III. Test-First | ✅ | tasks.md에서 각 User Story 별 테스트 작성 태스크를 구현 태스크보다 앞에 배치 예정. 신규 모든 함수에 단위 테스트 동반. |
| IV. Authoritative State | ✅ | 세션 발급 = backend, 세션 검증 = backend (http/ws/socket.io 모두). 자동 병합 결정 = backend(verified email guard). 클라이언트는 결정 미참여. |
| V. Progressive Simplicity (v1.1.0) | ✅ | 채택 라이브러리 4개 모두 검증된 minimal 선택. react-router·Passport·JWT 등 무거운 대안 거부. 자체 crypto 0건. |

**Post-design gate: PASS.** `/speckit-tasks`로 진행 가능.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

(원칙 위반 없음 — 비어 있음. 영속화 도입은 Technology Constraints의 "구체적 요구사항이 생긴 후 결정한다" 조항으로 정당화되어 위반에 해당하지 않음.)
