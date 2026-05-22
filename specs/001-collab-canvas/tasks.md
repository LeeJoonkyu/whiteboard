---

description: "Task list for Collaborative Canvas (MVP)"
---

# Tasks: Collaborative Canvas (MVP)

**Input**: Design documents from `/specs/001-collab-canvas/`

**Prerequisites**: plan.md (required), spec.md (required), research.md, data-model.md, contracts/, quickstart.md (all present)

**Tests**: **MANDATORY** in this project — Constitution v1.1.0 Principle III (Test-First, NON-NEGOTIABLE) makes tests a required deliverable for every user story, not an opt-in. Vitest (unit + integration) on FE/BE; Playwright (E2E) for multi-tab scenarios. Every user story includes its test tasks BEFORE its implementation tasks; tests must FAIL before implementation begins.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks).
- **[Story]**: Which user story this task belongs to (US1, US2, US3, US4). Setup, Foundational, Polish phases have no story label.
- Each task includes the exact file path that will be created or modified.

## Path Conventions

Project type: Web app (frontend + backend split). Layout per plan.md:

- `backend/src/`, `backend/tests/`
- `frontend/src/`, `frontend/tests/`
- `shared/protocol/` — message types imported by both
- `infra/` — Dockerfile + docker-compose

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Repository scaffolding for both packages, shared protocol module, Docker images, lint/test tooling.

- [ ] T001 Create directory skeleton (`backend/`, `frontend/`, `shared/protocol/`, `infra/`) at repo root per plan.md Project Structure
- [ ] T002 [P] Initialize backend with `backend/package.json` + `backend/tsconfig.json` + `backend/vitest.config.ts` (node env, deps: express, socket.io, y-websocket, yjs, dev: typescript, vitest, tsx)
- [ ] T003 [P] Initialize frontend with `frontend/package.json` + `frontend/vite.config.ts` + `frontend/tsconfig.json` + `frontend/vitest.config.ts` (jsdom) + `frontend/playwright.config.ts` (deps: react, react-dom, konva, react-konva, yjs, y-websocket, socket.io-client, dev: vite, vitest, @testing-library/react, @playwright/test)
- [ ] T004 [P] Initialize `shared/protocol/` as TS-only directory; configure `paths` aliases in both `backend/tsconfig.json` and `frontend/tsconfig.json` so each can import `@protocol/*`
- [ ] T005 [P] Create `infra/frontend.Dockerfile` (multi-stage: node:20-alpine build → nginx:alpine serve from `/usr/share/nginx/html`)
- [ ] T006 [P] Create `infra/backend.Dockerfile` (multi-stage: node:20-alpine build → node:20-alpine run; CMD `node dist/server.js`)
- [ ] T007 [P] Create `infra/docker-compose.yml` (frontend service: 8080→80, backend service: 3001→3001, shared bridge network) and `infra/.dockerignore` (`node_modules`, `dist`, `.git`, test outputs)
- [ ] T008 [P] Configure ESLint + Prettier across the workspace: root `.eslintrc.cjs` + per-package overrides; `npm run lint`, `npm run typecheck` scripts in both packages

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Backend HTTP+WS server + Y.Doc host; frontend App shell + connection-manager + nickname entry. **All user stories depend on this phase.**

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [ ] T009 [P] Define Socket.io event types in `shared/protocol/socket-events.ts` (PresenceJoinPayload, PresenceJoinedPayload, PresenceLeftPayload, PresenceRosterPayload, PresenceErrorPayload, CursorUpdatePayload, CursorBroadcastPayload + ClientToServer/ServerToClient interface maps) per `contracts/socket-events.md`
- [ ] T010 [P] Define Y.Doc layout in `shared/protocol/yjs-doc.ts` (constants: `Y_DOC_NAME = 'whiteboard'`, `Y_KEYS.{strokes,inProgressStrokes,shapes,stickyNotes}`; types: Stroke, StrokePartial, Shape, StickyNote) per `contracts/yjs-doc.md` + `data-model.md`
- [ ] T011 Create `backend/src/server.ts` with Express app + `http.createServer(app)` + GET `/health` returning 200; export bootstrap function
- [ ] T012 Attach socket.io to `backend/src/server.ts` (default path `/socket.io`, CORS allow same-origin + localhost dev) — modifies T011 file, sequential
- [ ] T013 Attach y-websocket server to `backend/src/server.ts` (path `/yjs`, gcEnabled true; uses Y.Doc from T014) — modifies T011 file, sequential
- [ ] T014 [P] Implement Y.Doc host singleton in `backend/src/yjs/document.ts` (creates and exports the single `Y.Doc` named `whiteboard`, in-memory only per FR-016; helper `getDoc()`)
- [ ] T015 [P] Frontend App shell in `frontend/src/App.tsx` with React state `{ phase: 'nickname' | 'canvas' }`; renders placeholder for the two phases
- [ ] T016 [P] Frontend connection manager in `frontend/src/net/connection-manager.ts` (creates and manages socket.io-client + y-websocket WebsocketProvider lifecycles; on disconnect → blocks local edits, replaces Y.Doc on reconnect per FR-017/R4)
- [ ] T017 [P] Frontend `frontend/src/ui/NicknameEntry.tsx` (controlled input + submit; rejects empty/whitespace-only nicknames per FR-001; emits onJoin callback)
- [ ] T018 [P] Backend vitest test in `backend/tests/unit/server-bootstrap.test.ts` (boot the server on ephemeral port, GET /health → 200, socket.io and y-websocket endpoints accept upgrade requests)
- [ ] T019 [P] Frontend vitest test in `frontend/tests/unit/nickname-entry.test.tsx` (empty input keeps submit disabled; non-empty enables and invokes onJoin)

---

## Phase 3: User Story 1 — Presence + Remote Cursors (P1) 🎯 MVP

**Goal**: Two users open the canvas, see each other's cursor and nickname in real-time.

**Independent Test**: Open the canvas in two browser contexts with different nicknames → moving the mouse in one tab updates the cursor in the other within ~200ms. No drawing required.

**Spec coverage**: User Story 1, FR-001–FR-005, SC-001, SC-002.

### Tests for User Story 1 (mandatory per Constitution III) ⚠️

> **Write these tests FIRST, ensure they FAIL before implementation.**

- [ ] T020 [P] [US1] Vitest unit in `backend/tests/unit/presence-registry.test.ts` (add/remove sessions, getRoster returns active sessions, empty nickname rejected at registry level)
- [ ] T021 [P] [US1] Vitest unit in `backend/tests/unit/cursor-relay.test.ts` (cursor:update from session A is rebroadcast to B as cursor:broadcast with sessionId; sender does not receive own update)
- [ ] T022 [P] [US1] Playwright E2E in `frontend/tests/e2e/us1-presence.spec.ts` (two browser contexts → enter nicknames → mouse moves in tab A → tab B observes remote cursor at expected position with nickname within 500ms; tab close → cursor disappears)

### Implementation for User Story 1

- [ ] T023 [P] [US1] `backend/src/presence/registry.ts` — `Map<sessionId, Session>` with `add(sessionId, nickname)`, `remove(sessionId)`, `updateCursor(sessionId, x, y)`, `getRoster(excludeSessionId?)`
- [ ] T024 [US1] `backend/src/presence/socket-handlers.ts` — register `connection` handler that wires `presence:join`, `cursor:update`, `disconnect`; on `disconnect` also call `getDoc().transact(() => yMap.delete(sessionId))` on `inProgressStrokes`; called from `server.ts` (depends on T014, T023; also adds one require/call line to T011's server.ts — coordinate sequentially with T013)
- [ ] T025 [P] [US1] `frontend/src/presence/SocketClient.ts` — wraps socket.io-client; methods `join(nickname)`, `sendCursor(x, y)`; emits typed events for `joined`, `left`, `roster`, `cursorBroadcast`, `error`
- [ ] T026 [US1] `frontend/src/presence/RemoteCursors.tsx` — Konva `Layer` rendering one `Group` per peer (small triangle/dot + nickname label); subscribes to SocketClient roster + cursorBroadcast (depends on T025)
- [ ] T027 [US1] Wire NicknameEntry → SocketClient → canvas phase in `frontend/src/App.tsx` (modifies T015 file, sequential w.r.t. T015; depends on T017, T025)

**Checkpoint US1**: 두 브라우저 탭에서 닉네임 입장 → 서로의 커서·닉네임이 ~200ms 이내 따라옴. 캔버스에 아무것도 그리지 않아도 US1 단독으로 검증 가능 (spec US1 Independent Test 만족).

---

## Phase 4: User Story 2 — Pen Tool (P1)

**Goal**: User selects pen tool and drags to draw freeform strokes; partial points stream to other users in real-time; completed strokes commit to shared canvas state.

**Independent Test**: One user draws a stroke → other user sees partial points appearing at ~50ms cadence, and the completed stroke as a single object within 500ms.

**Spec coverage**: User Story 2, FR-006–FR-008, FR-007a, SC-003, FR-015 (backend authoritative via Y.Doc).

### Tests for User Story 2 (mandatory) ⚠️

> **Write these tests FIRST, ensure they FAIL before implementation.**

- [ ] T028 [P] [US2] Vitest unit in `backend/tests/unit/yjs-stroke-transaction.test.ts` (atomic transaction: `inProgressStrokes.delete(sid)` + `strokes.push([finalStroke])` happen in single Y.transact; observers see both effects together)
- [ ] T029 [P] [US2] Vitest integration in `backend/tests/integration/stroke-convergence.test.ts` (boot real HTTP server, attach two Node y-websocket clients; client A streams partial points then commits; client B observes identical `strokes` array after sync)
- [ ] T030 [P] [US2] Playwright E2E in `frontend/tests/e2e/us2-pen.spec.ts` (tab A pen drag → tab B sees streaming partial points → tab A releases → tab B sees single completed stroke; covers spec US2 acceptance scenarios 1–3)

### Implementation for User Story 2

- [ ] T031 [P] [US2] `frontend/src/canvas/Stage.tsx` — Konva `Stage` with layers: background (grid), drawables, remote cursors slot (RemoteCursors from T026 mounted here)
- [ ] T032 [P] [US2] `frontend/src/canvas/yjs-binding.ts` — `observe(strokes)` + `observe(inProgressStrokes)` → Konva Line node add/update/remove; helpers `withTransaction(fn)`, `getDoc()`; this module will be EXTENDED in T038 and T042 (same file, sequential later)
- [ ] T033 [US2] `frontend/src/tools/PenTool.ts` — mousedown sets `inProgressStrokes.set(sessionId, { id, points: [start], style })`; mousemove with 50ms debounce pushes points; mouseup calls `withTransaction(() => { strokes.push([final]); inProgressStrokes.delete(sessionId); })` (depends on T031, T032, T014/T016)
- [ ] T034 [P] [US2] `frontend/src/ui/Toolbar.tsx` — tool selection palette (pen, rect, circle, sticky); pen is the default active tool; rect/circle/sticky buttons are placeholders wired in US3/US4 (same file, sequential later)

**Checkpoint US2**: 두 탭에서 한쪽이 그리는 곡선이 다른 쪽에 50ms 빈도로 부분 포인트, 완료 후 500ms 이내 단일 객체로 표시 (SC-003 통과).

---

## Phase 5: User Story 3 — Rect / Circle Shapes (P2)

**Goal**: User adds rectangle/circle shapes and drags them to reposition; movements sync to other users; concurrent moves resolve deterministically via Yjs CRDT (FR-012).

**Independent Test**: User A adds a rect, moves it (100,100)→(300,200); user B sees the rect at the same final position. Concurrent drags by both users resolve to a single deterministic position.

**Spec coverage**: User Story 3, FR-009–FR-012, SC-006.

### Tests for User Story 3 (mandatory) ⚠️

> **Write these tests FIRST, ensure they FAIL before implementation.**

- [ ] T035 [P] [US3] Vitest integration in `backend/tests/integration/shape-convergence.test.ts` (two Node clients concurrently move same shape; Yjs merge → both Y.Doc instances converge to identical x/y — FR-012, SC-006)
- [ ] T036 [P] [US3] Playwright E2E in `frontend/tests/e2e/us3-shapes.spec.ts` (toolbar add rect → drag → other tab matches position; concurrent drag from both tabs → final positions equal on both sides)

### Implementation for User Story 3

- [ ] T037 [US3] `frontend/src/tools/ShapeTool.ts` — toolbar 'rect'|'circle' selected → canvas click calls `shapes.set(uuid, { kind, x, y, w, h, authorSessionId })`; pointer drag on existing shape → `shapes.set(id, { ...prev, x, y })` per move event (depends on T032, T034)
- [ ] T038 [US3] Extend `frontend/src/canvas/yjs-binding.ts` — add `observe(shapes)` → Konva Rect/Circle nodes with `draggable: true`; on `dragend` event call `withTransaction` to write final position (SAME FILE as T032 — sequential after T032)
- [ ] T039 [US3] Extend `frontend/src/ui/Toolbar.tsx` — activate rect/circle buttons (toggle active state; ShapeTool reads selected tool) (SAME FILE as T034 — sequential after T034)

**Checkpoint US3**: 사각형/원형 추가 후 드래그 시 다른 탭에 즉시 반영. 두 탭이 동시에 같은 도형을 다른 방향으로 드래그해도 양쪽 최종 위치 동일 (SC-006).

---

## Phase 6: User Story 4 — Sticky Notes (P2)

**Goal**: User adds sticky notes with editable text; notes can be dragged; all changes sync to others.

**Independent Test**: User A adds a sticky note, types "Hello", user B sees the same note and text. Editing or moving propagates to all peers.

**Spec coverage**: User Story 4, FR-013, FR-014.

### Tests for User Story 4 (mandatory) ⚠️

> **Write these tests FIRST, ensure they FAIL before implementation.**

- [ ] T040 [P] [US4] Playwright E2E in `frontend/tests/e2e/us4-sticky.spec.ts` (sticky add → text input → blur/Esc to commit → drag → other tab observes all three changes; covers spec US4 acceptance scenarios 1–3)

### Implementation for User Story 4

- [ ] T041 [US4] `frontend/src/tools/StickyTool.ts` — canvas click adds `stickyNotes.set(uuid, { x, y, w: 200, h: 200, text: '', authorSessionId })`; single click on existing note → inline edit overlay → on blur/Esc `stickyNotes.set(id, { ...prev, text: newText })`; drag → `stickyNotes.set(id, { ...prev, x, y })`
- [ ] T042 [US4] Extend `frontend/src/canvas/yjs-binding.ts` — add `observe(stickyNotes)` → Konva `Group` (Rect background + Text foreground); render-side glue for the inline edit overlay positioning (SAME FILE — sequential after T038)
- [ ] T043 [US4] Extend `frontend/src/ui/Toolbar.tsx` — activate sticky button (SAME FILE — sequential after T039)

**Checkpoint US4**: 포스트잇 추가 + 텍스트 편집 + 드래그가 다른 탭에 동기화. 4개 user story 모두 독립 검증 가능.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Disconnect/reconnect verification, performance assertions, Docker compose validation, docs cleanup. **All tasks here may run after all user stories pass their checkpoints.**

- [ ] T044 [P] Vitest integration in `backend/tests/integration/disconnect.test.ts` (FR-017: when a client disconnects, server deletes `inProgressStrokes[sessionId]`; on reconnect, client receives full server state and any locally buffered changes are absent)
- [ ] T045 [P] Playwright E2E in `frontend/tests/e2e/disconnect.spec.ts` (kill backend during a stroke → frontend blocks input → restart backend → frontend resyncs to server state; the abandoned partial stroke is not present)
- [ ] T046 [P] Performance E2E in `frontend/tests/e2e/perf.spec.ts` (measures: cursor latency ≤200ms (SC-002), partial point latency ≤50ms / commit latency ≤500ms (SC-003), 200-object initial load ≤3s (SC-005); asserts the measured values)
- [ ] T047 [P] Validate `cd infra && docker compose up --build` end-to-end with two host browsers; append findings (port mapping confirmations, common gotchas) to `specs/001-collab-canvas/quickstart.md` Troubleshooting section
- [ ] T048 [P] Create `day04/whiteboard/README.md` with project overview + links to spec/plan/quickstart + one-line dev start (`cd infra && docker compose up`)
- [ ] T049 Code cleanup pass — remove TODOs, verify every module ≤200 lines (Constitution II), grep import graph to confirm zero `frontend/` → `backend/` direct imports (Constitution I); only `shared/protocol` imports allowed across the boundary

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1, T001–T008)**: T001 first; T002–T008 all `[P]` after T001.
- **Foundational (Phase 2, T009–T019)**: depends on Setup. **Blocks all user stories.** Within: T011→T012→T013 sequential (same file); T014/T015/T016/T017 parallel after T009/T010; tests T018/T019 parallel after their target modules exist.
- **User Stories (Phase 3–6)**: All depend on Foundational. Can proceed in parallel by team (P1: US1 + US2; P2: US3 + US4 after US2 due to shared `yjs-binding.ts` and `Toolbar.tsx`).
- **Polish (Phase 7)**: depends on all user stories.

### Cross-story file collisions (force sequential)

These files are touched by multiple tasks across stories. Do NOT parallelize their second/third edits:

- `backend/src/server.ts` — T011 → T012 → T013 (Foundational); also T024 adds one wiring line (after T013).
- `frontend/src/App.tsx` — T015 → T027.
- `frontend/src/canvas/yjs-binding.ts` — T032 (US2) → T038 (US3) → T042 (US4).
- `frontend/src/ui/Toolbar.tsx` — T034 (US2) → T039 (US3) → T043 (US4).

### User Story dependencies

- **US1 (P1)**: only depends on Foundational. Can be MVP on its own.
- **US2 (P1)**: only depends on Foundational. Reuses Stage from T031 (shared with RemoteCursors mount point T026; if US1 not done first, T026 can mount on a temporary overlay).
- **US3 (P2)**: depends on Foundational + reuses `yjs-binding.ts` (T032) and `Toolbar.tsx` (T034). Sequential after T032/T034.
- **US4 (P2)**: depends on Foundational + reuses extended `yjs-binding.ts` (T038) and `Toolbar.tsx` (T039). Sequential after US3 within those two files.

### Within each user story

- Tests written and observed FAILING before implementation (Constitution III).
- Models/data layer (Y.Map observers) before tools (which write to those maps).
- UI wiring last.

---

## Parallel Examples

### Setup phase — most tasks parallel after T001

```bash
# After T001 completes, launch in parallel:
T002 [P] backend/package.json + tsconfig + vitest
T003 [P] frontend/package.json + vite + vitest + playwright
T005 [P] infra/frontend.Dockerfile
T006 [P] infra/backend.Dockerfile
T007 [P] infra/docker-compose.yml + .dockerignore
T008 [P] root ESLint + Prettier
```

### US1 tests (all three [P])

```bash
# All three test files target different paths, no dependencies on each other:
T020 [P] [US1] backend/tests/unit/presence-registry.test.ts
T021 [P] [US1] backend/tests/unit/cursor-relay.test.ts
T022 [P] [US1] frontend/tests/e2e/us1-presence.spec.ts
```

---

## Implementation Strategy

### MVP First (US1 + US2 = the "P1" demo)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (blocking)
3. Complete Phase 3: US1 → checkpoint demoable (cursors-only canvas)
4. Complete Phase 4: US2 → checkpoint demoable (cursors + pen)
5. STOP and validate: this is a meaningful MVP that exercises Yjs + Socket.io split end-to-end

### Incremental Delivery

After MVP, US3 then US4 add value without breaking earlier stories:

- After US3 → diagram-style use cases
- After US4 → meeting/board use cases
- Polish (Phase 7) when all four checkpoints pass

### Parallel Team Strategy

With 2+ developers after Foundational:

- Dev A: US1 (presence) — independent of US2
- Dev B: US2 (pen) — independent of US1
- Then meet, both build on top of stage/toolbar shells
- US3 after US2 (yjs-binding.ts collision), US4 after US3 (same)

---

## Notes

- `[P]` = different files, no dependency on incomplete tasks. Marked conservatively — when in doubt, run sequentially.
- `[Story]` label maps task to a spec user story for traceability.
- Each user story is independently completable and testable per its Checkpoint.
- Tests FAIL before implementation begins (Constitution III).
- Commit cadence: after each logical group (e.g., all of Setup, then Foundational, then each US phase).
- Stop at any checkpoint to validate, demo, or hand off.
- Avoid: vague tasks, marking `[P]` on tasks that share a file, cross-story dependencies that break independence.
