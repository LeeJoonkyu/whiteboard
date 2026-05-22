# Contract: Socket.io Events

**Date**: 2026-05-21 | **Feature**: 001-collab-canvas

본 문서는 frontend ↔ backend 간 Socket.io 이벤트의 계약을 정의한다. 모든 페이로드는 JSON. 타입 정의의 source-of-truth는 [shared/protocol/socket-events.ts](../../../shared/protocol/socket-events.ts)(구현 시 생성). FE/BE 양쪽이 이 모듈을 import하며, 양방향 import는 금지(메시지 타입만 공유 — Constitution I).

## 연결 경로

- 기본 path: `/socket.io/` (Socket.io 표준)
- 인증: 없음(MVP). 닉네임 입력만 요구.

---

## 이벤트 표

### Client → Server

#### `presence:join`

사용자가 닉네임을 입력하고 입장 버튼을 눌렀을 때 1회 발송. 재연결 시에도 자동 재발송(새 sessionId 발급).

**Payload**:

```ts
{ nickname: string }
```

**제약**: `nickname.length >= 1 && nickname.trim().length >= 1`. 위반 시 서버는 `presence:error` 응답(아래) 후 연결을 끊지 않는다(클라이언트가 재입력 가능).

**Server side effects**:
- `Map<sessionId, Session>`에 엔트리 완성.
- `presence:joined` 전체 브로드캐스트.
- 본인에게 `presence:roster` 전송(현재 접속자 전체 목록).

---

#### `cursor:update`

마우스 이동 시 발송. 클라이언트에서 throttle/debounce 권장(50ms 권장 cadence).

**Payload**:

```ts
{ x: number; y: number }
```

좌표는 캔버스 로컬 좌표(왼쪽 위 0,0).

**Server side effects**:
- 서버 측 `Session.cursor` 갱신.
- 본인 제외 전체에게 `cursor:broadcast` 발송.

---

### Server → Client

#### `presence:joined`

새 사용자가 입장했을 때 전체에게 발송.

**Payload**:

```ts
{ sessionId: string; nickname: string }
```

**Client side effects**: roster에 추가, UI에 입장 알림(선택).

---

#### `presence:left`

사용자가 disconnect 했을 때 전체에게 발송.

**Payload**:

```ts
{ sessionId: string }
```

**Client side effects**: roster에서 제거, 해당 sessionId의 원격 커서 제거.

---

#### `presence:roster`

새로 접속한 사용자에게만 발송(개인 메시지). 현재 접속 중인 모든 다른 사용자 목록.

**Payload**:

```ts
{
  selfSessionId: string;
  sessions: Array<{
    sessionId: string;
    nickname: string;
    cursor: { x: number; y: number } | null;
  }>;
}
```

`sessions` 배열에 본인은 포함되지 않는다. `selfSessionId`로 본인 ID를 별도로 알린다.

**Client side effects**: roster 초기화.

---

#### `cursor:broadcast`

다른 사용자의 커서 갱신 알림(본인 제외 모두에게).

**Payload**:

```ts
{ sessionId: string; x: number; y: number }
```

**Client side effects**: roster의 해당 `sessionId.cursor` 갱신.

---

#### `presence:error`

`presence:join` 실패(예: 빈 닉네임) 시 본인에게만 발송.

**Payload**:

```ts
{ code: 'EMPTY_NICKNAME' | 'JOIN_FAILED'; message: string }
```

**Client side effects**: 닉네임 입력 화면 유지, 에러 메시지 표시.

---

## 시퀀스 다이어그램 요약

```
입장:
  C → S: connect (socket.io)
  C → S: presence:join { nickname }
  S → C: presence:roster { selfSessionId, sessions }
  S → all_others: presence:joined { sessionId, nickname }

커서 이동:
  C → S: cursor:update { x, y }   (≈50ms 빈도)
  S → all_others: cursor:broadcast { sessionId, x, y }

퇴장:
  C → S: disconnect (자동)
  S → all_others: presence:left { sessionId }
  S → Y.Doc: inProgressStrokes.delete(sessionId)   (서버 내부, Y.Doc 트랜잭션)
```

---

## 비고

- **idempotency**: 모든 이벤트는 idempotent 하지 않다(예: `cursor:update`는 마지막 값만 의미가 있음). 재전송 보장 없음.
- **순서 보장**: Socket.io는 동일 연결 내에서 순서를 보장. 다른 클라이언트와의 상대 순서는 서버 도착 순서.
- **버전**: 본 계약은 v1. 변경 시 `shared/protocol/socket-events.ts`에 SemVer 주석 추가.
