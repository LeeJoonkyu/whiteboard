# Quickstart: Email and Social Login

**Phase**: 1 — Design (Quickstart)
**Date**: 2026-05-21
**Plan**: [plan.md](./plan.md)

본 문서는 002-email-social-login 기능이 **구현 완료된 후** 로컬에서 끝까지 동작시키는 절차다. 현재 시점(설계 단계)에서는 아직 코드가 없으므로 `/speckit-tasks` → `/speckit-implement` 완료 후 본 문서대로 진행할 수 있다.

OAuth 앱 등록은 사용자 본인이 직접 해야 한다 (Client ID/Secret를 제3자가 발급 불가).

---

## 0. 사전 요구사항

- Node.js 20 LTS, npm 10+
- (선택) Docker 24+ for `docker compose` 경로
- 모던 브라우저 (Chrome/Firefox/Edge 최신)

---

## 1. 의존성 설치

```bash
cd day04/whiteboard

# 백엔드 신규 의존성 4종 + 기존
cd backend
npm install
# 신규 추가: better-sqlite3 argon2 arctic express-session better-sqlite3-session-store
# (devDeps: @types/express-session)

cd ../frontend
npm install
# 신규 의존성 없음
```

---

## 2. OAuth 앱 등록 (사용자가 직접)

### 2-A. GitHub OAuth App

1. https://github.com/settings/developers → **New OAuth App**
2. 입력:
   - **Application name**: `Whiteboard (local dev)`
   - **Homepage URL**: `http://localhost:5173`
   - **Authorization callback URL**: `http://localhost:5173/api/auth/github/callback`
3. 등록 후 표시되는 **Client ID** 복사
4. **Generate a new client secret** → 표시된 비밀값 즉시 복사 (한 번만 보임)

### 2-B. Google OAuth 2.0 Client

1. https://console.cloud.google.com → 프로젝트 생성/선택
2. **APIs & Services → OAuth consent screen** → External, app name 입력, scope에 `email` `profile` 추가
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**
4. Application type: **Web application**
5. **Authorized redirect URIs**: `http://localhost:5173/api/auth/google/callback`
6. 생성 후 **Client ID**와 **Client Secret** 복사

---

## 3. 환경 변수 설정

`backend/.env` 생성 (`backend/.env.example` 복사 후 채우기):

```bash
# 세션 서명용 — `openssl rand -hex 32` 또는 동등한 무작위 64자
SESSION_SECRET=<64-char-random>

# OAuth
GITHUB_CLIENT_ID=<from step 2-A>
GITHUB_CLIENT_SECRET=<from step 2-A>
GOOGLE_CLIENT_ID=<from step 2-B>
GOOGLE_CLIENT_SECRET=<from step 2-B>

# 콜백 base URL (frontend 주소; backend는 /api proxy를 통해 호출됨)
OAUTH_CALLBACK_BASE=http://localhost:5173

# SQLite 파일 경로 (기본값)
AUTH_DB_PATH=./data/auth.db

# 세션 만료 (일 단위, 기본 7)
SESSION_TTL_DAYS=7

# Node 환경
NODE_ENV=development
```

`backend/.gitignore`에 다음 줄이 있는지 확인 (없으면 추가):
```
.env
data/*.db
data/*.db-journal
```

---

## 4. 첫 기동 (개발 모드)

터미널 2개:

```bash
# Terminal A — backend
cd day04/whiteboard/backend
npm run dev
# → 포트 3001에서 listen
# → backend/data/auth.db 자동 생성 (CREATE TABLE IF NOT EXISTS 실행)

# Terminal B — frontend
cd day04/whiteboard/frontend
npm run dev
# → 포트 5173에서 Vite dev 서버
# → vite.config.ts의 server.proxy로 /api → http://localhost:3001 프록시
```

브라우저로 http://localhost:5173 접속.

---

## 5. 동작 확인 (수동 시연)

### 5-A. 이메일 가입 → 캔버스 입장
1. 로그인 페이지에서 **회원가입** 클릭
2. `alice@example.com` / `hunter2025` / `Alice` 입력 → 가입
3. 자동으로 캔버스 페이지로 이동, 우상단에 `Alice` 표시
4. 마우스를 움직여 본인 커서가 보이는지 확인

### 5-B. 로그아웃 → 재로그인
1. 캔버스 페이지에서 **로그아웃** 클릭
2. 로그인 페이지로 돌아감
3. 같은 이메일/비밀번호로 로그인 → 동일 displayName으로 캔버스 입장

### 5-C. GitHub 로그인
1. 로그아웃 상태에서 **GitHub로 로그인** 클릭
2. GitHub 인증 페이지로 리다이렉트 → 권한 승인
3. 콜백 후 캔버스 페이지로 이동, GitHub username/표시명으로 표시

### 5-D. Google 로그인
1. 5-C와 동일 흐름을 Google 버튼으로

### 5-E. 자동 병합 (동일 이메일)
1. 같은 GitHub/Google 이메일이 5-A의 이메일(`alice@example.com`)과 일치하면, OAuth 로그인 시 신규 계정이 아니라 5-A 계정으로 인식되는지 확인 (사용자 ID 동일 — `/api/auth/me` 응답으로 확인)

### 5-F. 게스트 입장 (FR-018)
1. 로그아웃 상태에서 로그인 페이지의 **게스트로 입장** 링크 클릭
2. 닉네임 입력 → 캔버스 입장
3. 인증 사용자와 같은 캔버스에서 함께 그리기 가능

### 5-G. 세션 만료 시연 (선택)
1. `SESSION_TTL_DAYS=0`(또는 짧은 값)로 변경 후 백엔드 재시작
2. 로그인 → 잠시 대기 → 새로고침 → 로그인 페이지로 리다이렉트되는지 확인

---

## 6. 테스트 실행

```bash
# 백엔드 단위 + 통합
cd backend && npm test
# → password.test, oauth.test, merge.test, session.test, auth-routes.test, ws-auth.test

# 프론트엔드 단위
cd frontend && npm test

# E2E (별도 터미널에서 dev 서버가 떠 있어야 함)
cd frontend && npm run test:e2e
# → signup-login, oauth-github (mock provider), guest-entry, logout
```

OAuth E2E는 실제 GitHub/Google 호출 없이 `playwright-msw` 또는 자체 mock 서버를 사용한다 (provider 의존성 제거).

---

## 7. Docker compose 경로

```bash
cd day04/whiteboard

# .env 파일은 backend/.env를 그대로 사용 (docker-compose.yml에서 env_file 지정)
cd infra
docker compose up --build
```

`infra/docker-compose.yml` 변경 사항:
- backend 서비스에 `volumes: ../backend/data:/app/data` 추가 → SQLite 파일이 호스트에 영속
- backend 서비스에 `env_file: ../backend/.env` 추가 → OAuth 자격 증명 주입
- backend 서비스의 `OAUTH_CALLBACK_BASE`는 컨테이너 외부에서 접근할 URL로 설정 (기본 http://localhost:5173)

---

## 8. 트러블슈팅

| 증상 | 원인 / 해결 |
|---|---|
| OAuth 콜백에서 `state_mismatch` | 브라우저 쿠키 차단(third-party 차단), 시간 동기화 문제. 시크릿 모드/다른 브라우저 시도. |
| `oauth_failed: code_exchange_failed` | Client ID/Secret 오타, callback URL 불일치. GitHub/Google 콘솔의 callback과 `.env`의 `OAUTH_CALLBACK_BASE` 정확히 일치 확인. |
| 로그인 직후 `/api/auth/me`가 401 | 쿠키 SameSite/Secure 설정 — 개발은 http이므로 `Secure=false` 확인. `credentials: 'include'` 누락 확인. |
| `better-sqlite3` 빌드 실패 | Node 버전(20 LTS) 확인. `npm rebuild better-sqlite3` 또는 `apt install build-essential` (Linux). |
| 가입은 되는데 비밀번호 로그인이 401 | argon2 native 빌드 실패 — backend 로그에 native module 에러가 없는지 확인. |
| 캔버스 입장 후 본인이 게스트로 보임 | 세션 쿠키가 ws upgrade에 안 실린 경우. vite.config의 `server.proxy.ws: true` + 동일 origin 확인. |

---

## 9. 다음 단계

본 quickstart는 spec 5개 user story 전부의 수동 확인 절차다. 추가 자동화:
- `/speckit-tasks` → Vitest/Playwright 태스크 분해
- `/speckit-implement` → 실제 코드 구현
- 향후 feature: 비밀번호 재설정 메일, 이메일 검증 메일, MFA, 계정 삭제, OAuth 연결 해제 UI
