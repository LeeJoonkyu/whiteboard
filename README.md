# Whiteboard — Real-Time Collaborative Canvas

단일 공용 캔버스에 닉네임만 입력하고 입장한 사용자들이 펜·도형·포스트잇으로 함께 작업하고, 서로의 커서를 실시간으로 보는 협업 화이트보드 MVP.

## Stack

- **Frontend**: React 18 + Vite + Konva.js + Yjs (`y-websocket`) + `socket.io-client` + TypeScript
- **Backend**: Node.js 20 + Express + `y-websocket` server + Socket.io + TypeScript
- **State sync**: Yjs CRDT for canvas objects (strokes, shapes, sticky notes); Socket.io for presence (cursors, join/leave)
- **Storage**: in-memory only (server restart clears the canvas)
- **Tests**: Vitest (unit + integration) + Playwright (E2E)

## Quick start

### Docker (recommended)

```bash
cd infra
docker compose up --build
```

- Frontend: <http://localhost:8080>
- Backend: <http://localhost:3001>

Open two browser windows on `http://localhost:8080`, enter different nicknames, and you should see each other's cursors and edits in real-time.

### Local dev (without Docker)

```bash
# Backend (port 3001)
cd backend && npm install && npm run dev

# Frontend (port 5173, in a second terminal)
cd frontend && npm install && npm run dev
```

Then open <http://localhost:5173>.

## Tests

```bash
# Backend (unit + integration)
cd backend && npm run test

# Frontend unit
cd frontend && npm run test:unit

# Frontend E2E (auto-starts backend + frontend dev servers)
cd frontend && npm run test:e2e
```

## Layout

```
backend/           Node.js + Express + Socket.io + y-websocket
frontend/          React + Vite + Konva.js
shared/protocol/   FE/BE-shared message types (Socket.io events + Y.Doc keys)
infra/             Dockerfile per service + docker-compose.yml
specs/             Spec-Kit artifacts (constitution, plan, tasks, contracts)
```

## Spec-Kit artifacts

- [Constitution v1.1.0](.specify/memory/constitution.md) — 5 ratified principles
- [Feature spec](specs/001-collab-canvas/spec.md) — user stories, FRs, success criteria
- [Plan](specs/001-collab-canvas/plan.md) — tech stack + structure + Constitution Check
- [Research](specs/001-collab-canvas/research.md) — 7 design decisions
- [Data model](specs/001-collab-canvas/data-model.md) — Y.Doc schema + Session state
- [Quickstart](specs/001-collab-canvas/quickstart.md) — manual verification scenarios
- [Tasks](specs/001-collab-canvas/tasks.md) — 49-task breakdown

## Notes / known limitations

- **Single canvas, no auth**: one URL, nickname-only entry. Multi-room is out of scope.
- **In-memory only**: server restart clears all content (per FR-016). Add y-leveldb or similar for persistence later.
- **Discard-on-disconnect**: per FR-017, local edits made while offline are discarded; on reconnect the client resyncs from server state.
- **`/test/reset` endpoint exists** for Playwright. It disconnects all sockets and clears Y.Doc collections. Gate behind `NODE_ENV !== 'production'` before any real deployment.
- **React StrictMode is disabled in dev** because the Yjs/y-websocket setup is not yet idempotent under double-mount; functionality is unaffected in production builds.
