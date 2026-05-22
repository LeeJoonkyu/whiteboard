# Quickstart: Collaborative Canvas

**Date**: 2026-05-21 | **Feature**: 001-collab-canvas

## 전제 조건

- Node.js 20 LTS, npm
- Docker / Docker Compose (통합 실행 시)

## 디렉토리 레이아웃

```
day04/whiteboard/
├── frontend/        # React + Vite + Konva + Yjs + Socket.io-client
├── backend/         # Node.js + Express + y-websocket + socket.io
├── shared/protocol/ # 메시지 타입 (FE/BE 공유)
├── infra/           # Dockerfile, docker-compose
└── specs/001-collab-canvas/   # 본 spec 디렉토리
```

각 패키지는 자체 `package.json`을 가진다. 루트에 npm workspaces를 둘지 여부는 `/speckit-tasks` 단계에서 결정.

## 로컬 개발 (Docker 없이)

```bash
# 1) 의존성 설치
cd backend && npm install && cd ..
cd frontend && npm install && cd ..

# 2) 백엔드 기동 (포트 3001 — 예시)
cd backend
npm run dev      # ts-node-dev 또는 tsx watch 로 server.ts 기동

# 3) 다른 터미널에서 프론트엔드 기동 (포트 5173 — Vite 기본)
cd frontend
npm run dev      # vite dev 서버

# 4) 브라우저에서 http://localhost:5173 열기
#    닉네임 입력 후 입장.
#    두 번째 브라우저(또는 시크릿 탭)에서 같은 URL 열어 협업 확인.
```

환경 변수(`frontend/.env.development`):

```
VITE_BACKEND_URL=http://localhost:3001
```

## 통합 실행 (Docker Compose)

```bash
cd infra
docker compose up --build
```

기본 매핑(예시 — `docker-compose.yml`에서 조정 가능):

| 서비스 | 호스트 포트 | 컨테이너 포트 | 용도 |
|---|---|---|---|
| frontend | 8080 | 80 | nginx 정적 서빙 |
| backend | 3001 | 3001 | Express + Socket.io + y-websocket |

브라우저: `http://localhost:8080`

## 테스트

### 단위 테스트 (Vitest)

```bash
cd backend && npm run test:unit
cd frontend && npm run test:unit
```

### 통합 테스트 (Vitest, backend)

```bash
cd backend && npm run test:integration
```

`backend/tests/integration/` 의 테스트는 실제 HTTP 서버를 기동하고 Node 환경의 `y-websocket` 클라이언트 2개를 붙여 컨버전스를 검증한다.

### E2E 테스트 (Playwright)

```bash
cd frontend && npm run test:e2e
```

`frontend/tests/e2e/` 의 테스트는 멀티 브라우저 컨텍스트로 2개 세션을 띄워 협업 시나리오(US1~US4)를 검증한다. 백엔드가 실행 중이어야 한다(Playwright config의 `webServer`로 자동 기동 권장).

## 검증 시나리오 (수동)

1. **US1 입장 & 커서 공유**:
   - 두 브라우저에서 닉네임 A, B로 입장.
   - A에서 마우스 이동 → B 화면에 A의 커서와 닉네임이 따라 움직이는지(평균 ≤200ms).
2. **US2 펜 스트로크**:
   - A에서 펜 툴 선택, 곡선 하나 그리기.
   - B 화면에서 그리는 과정이 부분 포인트 단위로 보이는지(≤50ms cadence).
   - 마우스를 떼는 순간 B 화면에서도 단일 객체로 확정(≤500ms).
3. **US3 도형**:
   - A에서 사각형 추가, 드래그 이동.
   - B 화면에서 같은 위치로 수렴.
   - A와 B가 동시에 같은 도형을 다른 방향으로 드래그 → 두 화면 모두에서 동일한 최종 위치(Yjs 결정적 수렴).
4. **US4 포스트잇**:
   - A에서 포스트잇 추가, 텍스트 입력.
   - B 화면에서 동일 텍스트 보이는지.
5. **단절/재연결 (FR-017)**:
   - 백엔드 컨테이너 일시 중지(`docker compose stop backend`).
   - A 브라우저에서 그리기 시도 → 입력이 차단(또는 무시)되는지.
   - 백엔드 재시작(`docker compose start backend`).
   - A 화면이 서버 상태로 재동기되는지. 단절 중 시도된 변경은 남아 있지 않아야 함.

## 트러블슈팅

- **Socket.io 연결 실패**: CORS 설정(`socket.io({ cors: { origin: '*' } })`) 확인.
- **y-websocket 연결 실패**: `ws://` 경로(`/yjs/whiteboard`)가 백엔드에서 attach 되어 있는지 확인.
- **두 브라우저에서 커서가 안 보임**: 동일 백엔드를 가리키는지 환경 변수 확인.

## 다음 단계

`/speckit-tasks` 를 실행해 `tasks.md`(우선순위별 작업 분해)를 생성하고, 이어서 `/speckit-implement` 로 단계적 구현으로 진입한다.
