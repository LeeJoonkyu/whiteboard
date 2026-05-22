<!-- SPECKIT START -->
Active plan: specs/002-email-social-login/plan.md
- Stack: React 18 + Vite + Konva.js + Yjs (`yjs`, `y-websocket`) + socket.io-client
- Backend: Node.js 20 + Express + y-websocket server + socket.io server
- Auth (002): `better-sqlite3` + `argon2` (argon2id) + `arctic` (GitHub/Google OAuth) + `express-session` + `better-sqlite3-session-store`
- Language: TypeScript 5.x (FE/BE 공통)
- Storage: Canvas Y.Doc in-memory (001 FR-016 유지); Users/sessions in SQLite at `backend/data/auth.db` (002 FR-017)
- Constitution: v1.1.0; 5 principles — FE/BE separation, modularity, test-first, authoritative real-time state, progressive simplicity (validated libraries allowed)
- Layout: backend/{src,data,tests}, frontend/src, shared/protocol/, infra/, specs/
- Test: Vitest (unit/integration), Playwright (e2e — collab + auth flows)
- Run: see specs/002-email-social-login/quickstart.md (requires user-registered GitHub/Google OAuth apps for social login)
- Previous plan: specs/001-collab-canvas/plan.md
<!-- SPECKIT END -->
