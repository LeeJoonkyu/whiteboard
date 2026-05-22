# backend/data

Runtime SQLite file location for auth (users, identities, sessions).

- File `auth.db` is created automatically on first server boot.
- All `*.db*` files are gitignored (see `backend/.gitignore`).
- In Docker, mount this directory as a volume so accounts persist across container restarts (see `infra/docker-compose.yml`).
