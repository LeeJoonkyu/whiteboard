# Phase 0 Research: Collaborative Canvas

**Date**: 2026-05-21 | **Feature**: 001-collab-canvas

Technical Context에 `NEEDS CLARIFICATION` 항목이 남아 있지 않으므로(이전 `/speckit-clarify` 및 사용자 지정 스택으로 모두 해소), 본 문서는 결정된 기술 선택들의 **근거**와 **대안**을 기록한다.

---

## R1. Yjs ↔ Konva 바인딩 전략

**Decision**: Yjs Y.Doc과 Konva 노드를 직접 binding 하는 얇은 어댑터 레이어를 작성한다. `y-konva` 같은 서드파티 헬퍼는 도입하지 않는다.

**Rationale**:
- 본 MVP의 대상 객체 타입(Stroke, Shape, StickyNote)이 3종으로 한정적이므로 일반 헬퍼의 추상화 비용이 회수되지 않는다.
- Yjs `observe()` 콜백 → Konva 노드 add/update/remove, Konva 이벤트(`mousemove`, `dragend`, ...) → Y.Doc 트랜잭션의 양방향 매핑은 모듈당 ≤100줄로 작성 가능.
- 자체 binding은 Constitution V(YAGNI)에 부합. 헬퍼 라이브러리 의존은 v1.1.0 완화 조항의 "단순화 목적"에 해당하지 않음.

**Alternatives considered**:
- `y-konva`: 활발히 유지되지 않으며 본 프로젝트의 Stroke 스트리밍(부분 포인트) 요구를 정확히 매핑하지 못함.
- Yjs를 거치지 않고 Konva 상태를 직접 Socket.io로 동기화: Constitution IV(authoritative state)는 만족하지만 결정적 수렴(FR-012)을 직접 구현해야 함 → v1.1.0이 Yjs를 명시적으로 허용한 동기.

## R2. Yjs Awareness vs. Socket.io 분리 근거

**Decision**: presence(커서 위치, 입퇴장, 닉네임)는 **Socket.io**로 처리한다. Yjs Awareness API는 사용하지 않는다.

**Rationale**:
- Constitution I(Strict FE/BE Separation)이 명확한 책임 경계를 요구한다. presence는 "일시적 상태"로 Y.Doc 영속(?) 영역과 의미론이 다르며, Awareness를 쓰면 두 의미가 한 채널에 섞인다.
- 닉네임 검증/세션 등록은 백엔드 단일 진실 소스가 되어야 한다(FR-002, FR-003). Socket.io 서버에서 세션 ID 발급과 닉네임 registry를 일원화하기 쉽다.
- presence는 LWW 의미로 충분하다(최신 커서 위치만 의미가 있음). CRDT 머지가 불필요하며 오히려 오버헤드.
- 학습/리뷰 관점에서 두 프로토콜의 역할 차이가 코드로 드러나는 것이 가독성에 유리.

**Alternatives considered**:
- Yjs Awareness 전용: 한 프로토콜로 통일되어 단순하지만, 백엔드가 nickname registry를 직접 관리하기 어렵고, FE/BE 책임 경계가 모호해진다.
- 두 가지를 다 쓰는 절충(Socket.io = 입퇴장 알림, Awareness = 커서): 한 도메인을 두 채널이 표현 → Constitution II(Modularity) 위반.

## R3. 백엔드 단일 HTTP 서버에 두 프로토콜 부착

**Decision**: 백엔드는 Node.js HTTP 서버 1개(예: `http.createServer()` 또는 Express 인스턴스)를 만들고, 그 위에 `socket.io`와 `y-websocket` 서버를 모두 attach한다. 경로 분리:

- `/socket.io/...` — Socket.io (presence)
- `/yjs/<docName>` — y-websocket (캔버스 상태)
- `/health` — Express GET 헬스체크
- `/` — (선택) 빌드된 frontend 정적 파일 (개발/docker-compose 환경에서는 frontend 컨테이너가 별도이므로 비활성)

**Rationale**:
- 컨테이너 하나에서 단일 포트로 운영할 수 있어 docker-compose 구성이 단순.
- y-websocket은 임의 `path`/`server` 옵션을 받을 수 있어 같은 HTTP 서버에 부착 가능.
- Socket.io는 `path: '/socket.io'`(기본값)을 그대로 사용.

**Alternatives considered**:
- 두 프로토콜에 각자 다른 포트: 명확하지만 docker-compose 네트워크와 CORS 규칙이 2배. MVP 단계에서 불필요.

## R4. Discard-on-disconnect 구현

**Decision**: 클라이언트의 `y-websocket` provider가 disconnect를 감지하면 즉시 로컬 Y.Doc 변경을 차단(`provider.disconnect()` + UI 입력 비활성화)하고, 재연결 시 새로운 Y.Doc 인스턴스를 만들거나 서버로부터 받은 첫 sync 메시지로 로컬 상태를 완전히 대체한다. presence 측 Socket.io는 자동 재연결 시 `presence:join`을 재전송하여 새 세션 ID를 발급받는다(이전 세션의 미전송 cursor는 폐기).

**Rationale**:
- FR-017과 정확히 일치: "미확정 입력 모두 폐기, 재연결 시 서버 상태 전체 재동기".
- Yjs의 기본 `y-websocket` 동작은 재연결 시 자동 merge인데, 본 spec은 그것을 명시적으로 거부함. 따라서 provider를 끄거나 Doc을 새로 만드는 방어 코드가 필요.

**Alternatives considered**:
- Yjs 기본 merge에 맡기기: spec FR-017 위반. 단절 중 본인이 그린 변경이 재연결 후 머지되어 다른 사용자에게 보이게 됨.
- 클라이언트 측 변경 큐잉: 본인이 보기엔 자연스럽지만 spec이 명시적으로 폐기를 선택했으므로 미구현.

## R5. 펜 스트로크 실시간 스트리밍

**Decision**: 진행 중인 스트로크는 새 객체로 Y.Map의 임시 영역(예: `inProgressStrokes: Y.Map<sessionId, StrokePartial>`)에 push하고, 50ms 디바운스로 부분 포인트 array에 append. 마우스를 떼는 순간 `strokes: Y.Array<Stroke>`에 최종 commit(append)하고 `inProgressStrokes` 엔트리를 삭제. 단절 시(R4) 본인 sessionId의 `inProgressStrokes` 엔트리는 클라이언트에서 정리 신호를 보내거나 서버 측 timeout으로 정리.

**Rationale**:
- 부분 포인트가 메인 `strokes` 배열에 들어가지 않으므로 SC-005(초기 로드 200개)에 미완료 스트로크가 섞이지 않음.
- 데이터 구조가 명시적이라 신규 접속자가 "그려지는 중"임을 식별하기 쉽다(렌더링 시 inProgressStrokes도 같이 표시).
- Y.Map은 키 삭제 시점이 명확하여 강제 정리(R4)가 쉽다.

**Alternatives considered**:
- 단일 `strokes` 배열에 미완료 스트로크도 append하고 완료 시 flag 갱신: 데이터 모델이 모호해지고 SC-005 측정이 어려워짐.
- 부분 포인트를 Socket.io로 전송: presence와 의미가 섞임. R2 결정과 모순.

## R6. Docker 빌드 전략

**Decision**:
- `infra/frontend.Dockerfile` — multi-stage:
  - Stage 1 (build): `node:20-alpine` → `npm ci` → `npm run build` (Vite 정적 산출물)
  - Stage 2 (serve): `nginx:alpine` → `COPY --from=build /app/dist /usr/share/nginx/html`
- `infra/backend.Dockerfile` — multi-stage:
  - Stage 1 (build): `node:20-alpine` → `npm ci` → `npm run build` (tsc)
  - Stage 2 (run): `node:20-alpine` → `npm ci --omit=dev` → `node dist/server.js`
- `infra/docker-compose.yml` — 두 서비스 + bridge 네트워크. `frontend` 는 80포트, `backend` 는 3001포트 노출(예시). 환경 변수로 `BACKEND_URL`(frontend가 빌드 시 또는 런타임에 참조)을 주입.
- `infra/.dockerignore` — `node_modules`, `dist`, `.git`, 테스트 산출물 제외.

**Rationale**:
- 두 컨테이너 모두 multi-stage로 최종 이미지 크기 최소화.
- frontend는 정적 산출물이므로 nginx가 적합(Node 런타임 불필요).
- backend는 Node.js 그대로 실행. Express + Socket.io + y-websocket이 한 프로세스에서 동작.

**Alternatives considered**:
- 단일 컨테이너(Node가 frontend 정적도 서빙): 단순하지만 "각각 독립 컨테이너로 배포 가능" 사용자 요구에 어긋남.
- Bun/Deno: Yjs/Socket.io 생태계가 Node에 최적화되어 있으므로 학습 비용 대비 이점 없음.

## R7. 테스트 전략

**Decision**:
- **단위 테스트(Vitest)**: 순수 함수, 메시지 직렬화, Y.Doc 트랜잭션 헬퍼, presence registry. 외부 의존성(WebSocket, Konva DOM)은 주입 가능한 인터페이스로 모킹.
- **통합 테스트(Vitest, backend/tests/integration/)**: 실제 HTTP 서버 기동 → 2개 클라이언트(`y-websocket` + Node 환경 Y.Doc) 접속 → 객체 추가/이동 → 양쪽 Doc 컨버전스 검증. FR-012(결정적 수렴), FR-017(disconnect discard)이 주 대상.
- **E2E 테스트(Playwright, frontend/tests/e2e/)**: 멀티 컨텍스트로 2개 브라우저 세션 → 닉네임 입력 → 한쪽에서 펜/도형 작업 → 다른 쪽 화면에서 보이는지 확인. SC-002/003/006 검증.

**Rationale**:
- Constitution III(Test-First)를 만족하려면 user story별 독립 테스트가 필요.
- Yjs/Socket.io는 Node에서도 동작하므로 통합 테스트가 실 환경과 가깝게 작성 가능.
- E2E는 실제 사용자 시나리오 검증에 필수(특히 멀티탭).

**Alternatives considered**:
- E2E만으로 모든 검증: 느리고 디버깅 어려움. Constitution II(Modularity)의 모듈 단위 검증 의도와 어긋남.

---

## Summary of decisions

| ID | 결정 | 핵심 근거 |
|---|---|---|
| R1 | Yjs↔Konva 직접 binding | YAGNI; 대상 객체 타입 3종 |
| R2 | Presence는 Socket.io 전담 | Constitution I, FR-002/003 |
| R3 | 백엔드 단일 HTTP에 두 프로토콜 부착 | docker-compose 단순화 |
| R4 | Discard-on-disconnect를 명시적 구현 | FR-017 |
| R5 | inProgressStrokes Y.Map 별도 영역 | SC-005, R4와 호환 |
| R6 | Multi-stage Dockerfile + compose | 사용자 요구사항 |
| R7 | Vitest 단위/통합 + Playwright E2E | Constitution III |

**Phase 0 status: COMPLETE.** 모든 `NEEDS CLARIFICATION` 해소됨.
