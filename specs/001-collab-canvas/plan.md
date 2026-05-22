# Implementation Plan: Collaborative Canvas (MVP)

**Branch**: `001-collab-canvas` *(spec directory; no git branch)* | **Date**: 2026-05-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-collab-canvas/spec.md`

## Summary

단일 공용 캔버스에 닉네임만 입력하고 입장한 사용자들이 펜/도형/포스트잇으로 함께 작업하고, 서로의 커서를 실시간으로 보는 협업 화이트보드 MVP를 구현한다. 객체 상태(스트로크/도형/포스트잇)는 Yjs CRDT 문서로 관리하여 동시 편집 시 결정적 수렴을 보장하고, 일시적 presence(커서, 입퇴장 알림)는 Socket.io로 분리 처리한다. 백엔드는 단일 Y.Doc 인메모리 호스트로 권위 소스 역할(Constitution IV)을 한다. 프론트엔드와 백엔드는 독립 Docker 컨테이너로 분리되며 docker-compose로 통합 기동한다.

## Technical Context

**Language/Version**: TypeScript 5.x (프론트엔드 + 백엔드 공통)

**Primary Dependencies**:

- 프론트엔드: React 18, Vite, Konva.js (react-konva), Yjs (`yjs`, `y-websocket` client), `socket.io-client`
- 백엔드: Node.js 20 LTS, Express(최소: `/health` + 정적 파일), `y-websocket` 서버 모듈, `socket.io` 서버

**Storage**: 인메모리 전용 (FR-016) — DB 없음, 영속화 없음. Y.Doc는 서버 프로세스 메모리에만 유지.

**Testing**: Vitest(단위 — FE/BE 양쪽, `@testing-library/react` 포함), Playwright(E2E — 멀티탭 협업 시나리오)

**Target Platform**: 데스크톱 브라우저(Chrome/Firefox/Edge 최신), Linux 컨테이너 런타임(Docker)

**Project Type**: Web app (frontend + backend 분리 — Option 2)

**Performance Goals**:

- 커서 위치 갱신: 평균 ≤200ms (SC-002)
- 펜 스트로크 부분 포인트 스트리밍: 평균 ≤50ms (SC-003)
- 펜 스트로크 완료 후 다른 사용자에게 단일 객체로 표시: ≤500ms (SC-003)
- 신규 입장 시 200개 객체 초기 로드: ≤3초 (SC-005)

**Constraints**:

- 인메모리 전용 (영속화 금지) — FR-016
- Discard-on-disconnect (FR-017): 단절 시 미확정 입력 폐기, 재연결 시 서버 상태 전체 재동기
- Constitution I–V 준수 (특히 FE/BE 책임 분리, Test-First, 백엔드 권위 소스)
- 메시지/문서 스키마는 `shared/protocol/` 디렉토리로 FE/BE가 공유 (양방향 import 금지)

**Scale/Scope**: 단일 캔버스 1개, 동시 접속자 10명 목표(SC-004), 캔버스 객체 ~200개까지 정상 동작

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

본 프로젝트는 Constitution v1.1.0(2026-05-21)을 기준으로 한다. 각 원칙별 통과 여부:

| 원칙 | 상태 | 근거 |
|---|---|---|
| **I. Strict FE/BE Separation** | ✅ Pass | `backend/`와 `frontend/` 디렉토리 분리. 양방향 import 없음. 공유는 오직 `shared/protocol/` 의 메시지 타입 상수/타입 정의로 한정. WebSocket(Socket.io) + y-websocket 만이 FE→BE 경로. |
| **II. Modularity** | ✅ Pass | 책임별 디렉토리(`canvas/`, `presence/`, `tools/`, `net/`, `ui/` 등). 모듈 간 결합은 명시적 인터페이스로 한정. 200줄 룰 적용. |
| **III. Test-First (NON-NEGOTIABLE)** | ✅ Pass | Vitest + Playwright 셋업이 Setup phase에 포함. 모든 user story는 구현 전 테스트 작성. 외부 의존성(WebSocket, Konva, 시간)은 주입 가능한 형태로 설계. |
| **IV. Authoritative Real-Time State** | ✅ Pass | 백엔드가 단일 Y.Doc 호스트. 모든 객체 변경은 y-websocket 서버 거쳐 다른 클라이언트로 브로드캐스트. 클라이언트 낙관적 업데이트는 Yjs 로컬 적용 후 서버 확정으로 수렴. presence(커서)도 Socket.io 서버를 거쳐 브로드캐스트. |
| **V. Progressive Simplicity (v1.1.0)** | ✅ Pass | Yjs는 v1.1.0에서 명시적으로 허용된 "검증된 라이브러리" 사용 케이스. 자체 CRDT/OT 알고리즘은 구현하지 않음. 영속화·플러그인·다중 캔버스 미도입(YAGNI). |

**Initial gate: PASS.** Phase 0 진행 가능.

## Project Structure

### Documentation (this feature)

```text
specs/001-collab-canvas/
├── spec.md                  # Feature specification (already exists)
├── plan.md                  # This file
├── research.md              # Phase 0 output
├── data-model.md            # Phase 1 output (Y.Doc 구조)
├── quickstart.md            # Phase 1 output (실행 가이드)
├── contracts/               # Phase 1 output
│   ├── socket-events.md     # Socket.io 이벤트 스키마
│   └── yjs-doc.md           # Y.Doc 컬렉션/필드 계약
├── checklists/
│   └── requirements.md      # /speckit-specify 산출물
└── tasks.md                 # Phase 2 (/speckit-tasks 가 생성, 본 파일에서는 미생성)
```

### Source Code (repository root: `day04/whiteboard/`)

```text
backend/
├── src/
│   ├── server.ts                  # Express + Socket.io + y-websocket wiring
│   ├── yjs/                       # Yjs document hosting (one shared Y.Doc, in-memory)
│   ├── presence/                  # Socket.io rooms, cursor relay, nickname registry
│   └── lib/                       # shared message schema imports
└── tests/
    ├── unit/                      # 순수 함수/모듈 단위 테스트 (Vitest)
    └── integration/               # 실제 서버 기동 + 멀티 클라이언트 컨버전스

frontend/
├── src/
│   ├── canvas/                    # Konva stage + Yjs doc binding
│   ├── presence/                  # Socket.io 클라이언트, 원격 커서 레이어
│   ├── tools/                     # pen, shape (rect/circle), sticky note
│   ├── net/                       # Yjs/Socket.io 연결 관리 (재연결 시 discard)
│   └── ui/                        # nickname entry, toolbar
└── tests/
    ├── unit/                      # 컴포넌트/훅 단위 (Vitest + @testing-library/react)
    └── e2e/                       # Playwright; 멀티 탭으로 협업 검증

infra/
├── frontend.Dockerfile            # multi-stage: build → nginx static
├── backend.Dockerfile             # multi-stage: build → node:20-alpine
├── docker-compose.yml             # frontend + backend 서비스 + 네트워크
└── .dockerignore

shared/
└── protocol/                      # 메시지 타입 정의 (FE/BE 공유 — Constitution I, II)
    ├── socket-events.ts           # Socket.io 이벤트 스키마 (cursor:update, presence:join, presence:leave)
    └── yjs-doc.ts                 # Y.Doc 구조(컬렉션 이름, Awareness 필드) 상수/타입
```

**Structure Decision**: plan-template Option 2(Web application: frontend + backend split)를 채택. 원래 템플릿의 Option 1/3 옵션 트리는 삭제하고 위 구조만 채택한다. `shared/protocol/`은 옵션 2에는 명시되어 있지 않으나 Constitution I(메시지 스키마는 분리 모듈)을 만족하기 위해 추가했다. `infra/`도 Docker 산출물을 한곳에 모으기 위해 추가했다.

## Post-Design Constitution Check (after Phase 1)

| 원칙 | 재검토 | 비고 |
|---|---|---|
| I. FE/BE Separation | ✅ | `shared/protocol/` 만 양쪽이 import. FE→BE 직접 호출 경로 없음. |
| II. Modularity | ✅ | data-model.md / contracts/ 에 정의된 인터페이스가 모듈 경계를 명시. |
| III. Test-First | ✅ | tasks.md(추후 `/speckit-tasks`)에서 각 user story 별 테스트 우선 작성. |
| IV. Authoritative State | ✅ | Y.Doc 호스트는 백엔드 1대. 객체 ID 발급도 백엔드. presence registry도 백엔드. |
| V. Progressive Simplicity (v1.1.0) | ✅ | Yjs 외에 추가 추상화 도입 없음. y-konva 같은 헬퍼는 도입하지 않고 직접 binding. |

**Post-design gate: PASS.** `/speckit-tasks`로 진행 가능.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

(원칙 위반 없음 — 비어 있음)
