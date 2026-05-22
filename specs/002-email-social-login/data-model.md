# Data Model: Email and Social Login

**Phase**: 1 — Design
**Date**: 2026-05-21
**Plan**: [plan.md](./plan.md)
**Spec entities**: User Account, Auth Identity, Session

본 문서는 spec의 Key Entities를 SQLite 스키마·상태 전이·검증 규칙·자동 병합 로직으로 구체화한다. 모든 SQL은 `better-sqlite3`의 prepared statement로 실행한다.

---

## SQLite 스키마

파일: `backend/data/auth.db`
생성: 백엔드 부팅 시 `backend/src/lib/db.ts`가 `CREATE TABLE IF NOT EXISTS` + 인덱스를 idempotent하게 실행.

```sql
-- users: 단일 사용자 계정
CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,                  -- uuid v4
    email         TEXT NOT NULL,                     -- 정규화: lowercase, trim
    display_name  TEXT NOT NULL,                     -- 1~32자
    password_hash TEXT,                              -- argon2id; OAuth-only 사용자는 NULL
    created_at    INTEGER NOT NULL,                  -- epoch ms
    updated_at    INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email);

-- auth_identities: 사용자 ↔ 인증 수단(local/github/google) 다대일 연결
CREATE TABLE IF NOT EXISTS auth_identities (
    id               TEXT PRIMARY KEY,               -- uuid v4
    user_id          TEXT NOT NULL,                  -- FK → users.id
    provider         TEXT NOT NULL,                  -- 'local' | 'github' | 'google'
    provider_user_id TEXT,                           -- provider별 식별자 (local은 NULL)
    linked_at        INTEGER NOT NULL,               -- epoch ms
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
-- (provider, provider_user_id) 조합 유일성. local은 provider_user_id가 NULL이라 SQLite UNIQUE에서 자동 제외.
CREATE UNIQUE INDEX IF NOT EXISTS auth_identities_provider_unique
    ON auth_identities(provider, provider_user_id)
    WHERE provider_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS auth_identities_user_idx ON auth_identities(user_id);

-- sessions: express-session 호환 스키마 (better-sqlite3-session-store가 관리)
-- 참고: 라이브러리가 자체 테이블을 생성·관리하므로 우리는 직접 정의하지 않고 의존한다.
-- 다만 운영 가시성을 위해 본 문서에 논리 구조를 기록:
--   sid TEXT PRIMARY KEY, sess TEXT (JSON: { userId, displayName, source }), expired INTEGER
```

**FK 비고**: SQLite는 기본적으로 FK 강제가 OFF — `PRAGMA foreign_keys = ON;`을 연결 시점에 실행한다 (`db.pragma('foreign_keys = ON')`).

---

## 엔터티 정의

### User Account (`users` 행 1개)

| 필드 | 타입 | 출처 | 제약 |
|---|---|---|---|
| `id` | uuid v4 | 가입/첫 OAuth 콜백 시 발급 | 영구 불변 |
| `email` | string | 가입 입력 또는 OAuth verified email | RFC 5322 형식; lowercase 정규화; UNIQUE |
| `displayName` | string | 가입 입력 또는 OAuth 표시명/username fallback | 1~32자, 공백 trim |
| `passwordHash` | string \| null | 이메일 가입 시 argon2id 결과 | argon2 표준 인코딩(`$argon2id$...`); OAuth-only는 null |
| `createdAt` | epoch ms | 행 INSERT 시각 | 불변 |
| `updatedAt` | epoch ms | 표시명/비밀번호 변경 시각 | 자동 갱신 |

**불변식**:
- `passwordHash IS NULL`이면 `auth_identities`에 `provider IN ('github','google')` 행이 최소 1개 존재해야 함 (로그인 수단 없는 계정 금지)

### Auth Identity (`auth_identities` 행 N개)

| 필드 | 타입 | 제약 |
|---|---|---|
| `id` | uuid v4 | 영구 불변 |
| `userId` | FK | `users.id` |
| `provider` | enum | `'local' \| 'github' \| 'google'` |
| `providerUserId` | string \| null | `local`은 null, OAuth는 provider 응답의 `sub`/`id` |
| `linkedAt` | epoch ms | 연결 시각 |

**불변식**:
- 한 user_id는 같은 provider를 두 번 가질 수 없음 (UNIQUE(provider, provider_user_id)로 OAuth만 강제 — local은 user_id별 0~1개를 애플리케이션 레벨로 보장)
- 한 (provider, provider_user_id)는 단 하나의 user_id에만 연결됨 — 자동 병합 규칙(FR-019, FR-010)이 이를 보장

### Session (express-session 관리)

| 필드 | 타입 | 의미 |
|---|---|---|
| `sid` | string | 쿠키 값 (HMAC 서명) |
| `userId` | uuid | 로그인 사용자 |
| `displayName` | string | 캐시 — DB 조회 줄이기 위해 세션에 복제 |
| `source` | enum | 발급 수단 — `'local' \| 'github' \| 'google'` |
| `issuedAt` | epoch ms | 로그인 성공 시각 |
| `lastSeenAt` | epoch ms | 매 요청 시 갱신 (rolling expiry) |
| `expiresAt` | epoch ms | `lastSeenAt + 7 days` |

**참고**: 게스트는 세션 DB 행을 만들지 않는다. 게스트 식별은 ws/socket.io 연결 시 1회 발급하는 in-memory `guestId`와 닉네임으로만 처리한다 (FR-018, 영속화 불필요).

---

## 검증 규칙

| 필드 | 규칙 | 출처 |
|---|---|---|
| email | RFC 5322 simple regex; lowercase; 길이 ≤254 | FR-002 |
| password | 길이 ≥8; 숫자(0-9) 최소 1자 | FR-004 |
| displayName | trim 후 1~32자; 줄바꿈/제어문자 거부 | derived |
| 로그인 실패 응답 | 항상 `{ error: "invalid_credentials" }` (필드 식별 불가) | FR-007, SC-004 |

비밀번호 정책 위반은 회원가입 응답에서 사유 코드와 함께 401이 아닌 **400**으로 반환한다 (잘못된 요청 / 인증 실패와 구분).

---

## 상태 전이

### User 생성 (signup or OAuth first-time)

```
(no row)
   │
   ├─ 이메일 가입 (POST /signup): users 행 INSERT (password_hash 설정) + auth_identities(local, provider_user_id=NULL) INSERT
   │
   └─ OAuth 콜백 첫 호출: users 행 INSERT (password_hash=NULL) + auth_identities(provider, provider_user_id) INSERT
       └─ 단, verified email이 기존 users.email과 일치하면 신규 INSERT 대신 기존 user_id에 auth_identities만 추가 (FR-019 자동 병합)
```

### User 로그인 (재방문)

```
이메일 로그인: users 조회 by email → password_hash 비교 → 성공 시 세션 발급
OAuth 로그인:
  ├─ auth_identities 조회 by (provider, provider_user_id) → 일치 user_id로 세션 발급 (FR-010)
  └─ 미일치 → 자동 병합 로직 호출 (아래)
```

### Session 만료 / 무효화

```
active  ──(요청 발생)── active (lastSeenAt 갱신, expiresAt = lastSeenAt + 7d)
        ──(7d 비활성)── expired (DB에서 자동 cleanup 또는 검증 시 만료 처리)
        ──(logout)──── revoked (DB에서 즉시 삭제)
```

---

## 자동 병합 로직 (FR-019)

위치: `backend/src/auth/merge.ts`

```ts
// 의사 코드
function resolveOAuthLogin(provider, providerUserId, providerEmail, emailVerified, displayName):
    existing = identitiesStore.findBy(provider, providerUserId)
    if existing:
        return existing.userId                            // 동일 provider 재로그인 (FR-010)

    if emailVerified and providerEmail:
        sameEmailUser = usersStore.findByEmail(providerEmail.toLowerCase())
        if sameEmailUser:
            identitiesStore.insert(sameEmailUser.id, provider, providerUserId)
            return sameEmailUser.id                       // 자동 병합 (FR-019)

    // 신규 사용자
    newUser = usersStore.insert(email=providerEmail or generated-placeholder,
                                 displayName=displayName,
                                 passwordHash=NULL)
    identitiesStore.insert(newUser.id, provider, providerUserId)
    return newUser.id
```

**가드**:
- `emailVerified == false`이면 같은 이메일이라도 병합하지 않는다 (Edge Cases, Assumption 8 of spec)
- provider가 이메일을 반환하지 않거나 null이면 placeholder(예: `noreply+<providerUserId>@<provider>.local`)로 신규 user 생성 — 이후 사용자가 직접 이메일을 추가할 수 있게 하는 흐름은 후속 feature

---

## 무결성 / 트랜잭션 정책

- `signup`, OAuth 콜백의 user+identity 생성, 자동 병합 등 다중 INSERT는 단일 SQLite 트랜잭션(`db.transaction(...)`)으로 묶는다 — 부분 INSERT 방지
- `email` UNIQUE 위반은 `SQLITE_CONSTRAINT_UNIQUE`로 잡아 사용자 친화 메시지(`이미 가입된 이메일입니다`)로 변환
- 외래키 무결성 위반(존재하지 않는 user_id로 identity insert)은 발생할 수 없는 시나리오이지만, 발생 시 500으로 응답하고 로깅
