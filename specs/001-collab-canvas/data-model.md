# Data Model: Collaborative Canvas

**Date**: 2026-05-21 | **Feature**: 001-collab-canvas

본 문서는 Yjs `Y.Doc` 구조(객체 상태)와 Socket.io presence 상태(서버 메모리)를 정의한다. 영속화는 없으며(FR-016), 모든 데이터는 서버 프로세스 메모리에만 존재.

## 1. Y.Doc 구조 (객체 상태 — Yjs로 동기화)

서버와 클라이언트가 동일한 `Y.Doc` 인스턴스(이름: `whiteboard`)를 공유한다. 다음 최상위 컬렉션을 가진다.

### 1.1 `strokes: Y.Array<Stroke>` — 완료된 펜 스트로크 (append-only)

각 원소(`Stroke`)는 다음 구조의 plain object:

| Field | Type | 설명 |
|---|---|---|
| `id` | `string` | 클라이언트 생성 UUID v4. 전역 유일. |
| `authorSessionId` | `string` | 작성자 Socket.io 세션 ID. |
| `points` | `Array<{ x: number; y: number; t: number }>` | 좌표 시퀀스(시간 t는 ms 단위, 상대 또는 절대). |
| `style` | `{ color: string; width: number }` | MVP는 기본값만 사용(검정, 굵기 2). |

**제약**:
- 완료된 스트로크만 들어감(`inProgressStrokes`와 분리, R5 참고).
- append-only — 삭제/수정 없음(MVP 범위 밖).

### 1.2 `inProgressStrokes: Y.Map<sessionId, StrokePartial>` — 그리는 중 스트로크

키는 작성자 `sessionId`(한 사용자가 동시에 두 스트로크를 그릴 수는 없다고 가정). 값은:

| Field | Type | 설명 |
|---|---|---|
| `id` | `string` | 완료 시 `strokes`에 옮겨질 때 동일 ID 사용. |
| `points` | `Array<{ x: number; y: number; t: number }>` | 50ms 디바운스로 append되는 부분 포인트들. |
| `style` | `{ color: string; width: number }` | 위와 동일. |

**제약**:
- 스트로크 완료(마우스 떼는 순간) → 같은 트랜잭션 내에서: ① `strokes.push([fullStroke])` ② `inProgressStrokes.delete(sessionId)`.
- 클라이언트 disconnect(FR-017) → 해당 sessionId 엔트리 정리. 서버는 sessionId 종료 시점에 `inProgressStrokes` 키 정리 책임을 진다.

### 1.3 `shapes: Y.Map<id, Shape>` — 사각형/원형 도형

키는 도형 ID(클라이언트 생성 UUID v4). 값:

| Field | Type | 설명 |
|---|---|---|
| `kind` | `'rect' \| 'circle'` | 도형 종류. |
| `x`, `y` | `number` | 좌상단(rect) 또는 중심(circle) 좌표. |
| `w`, `h` | `number` | 가로/세로 크기(원형은 둘 다 지름). |
| `authorSessionId` | `string` | 생성자. |

**상태 전이**:
- 생성: `shapes.set(id, { ... })` — 한 번
- 이동: 같은 `id`로 `shapes.set(id, { ...prev, x: newX, y: newY })` — Yjs CRDT 머지가 결정적 수렴 보장(FR-012).
- 삭제: MVP 범위 밖(Assumptions).

### 1.4 `stickyNotes: Y.Map<id, StickyNote>` — 포스트잇

키는 UUID v4. 값:

| Field | Type | 설명 |
|---|---|---|
| `x`, `y` | `number` | 좌상단 좌표. |
| `w`, `h` | `number` | 크기(MVP 기본값 고정 예: 200×200). |
| `text` | `string` | 본문(`Y.Text`가 아닌 일반 문자열 — MVP는 동시 텍스트 편집 미지원, LWW로 충분). |
| `authorSessionId` | `string` | 생성자. |

**상태 전이**: 도형(`shapes`)과 동일. 텍스트 편집은 `text` 필드 전체 교체(Yjs Map.set).

### 1.5 (없음) Cursor / Presence

**커서와 입퇴장 상태는 Y.Doc에 두지 않는다.** Socket.io presence registry로 분리(R2). 그 이유와 구조는 §2 참조.

---

## 2. Presence 상태 (서버 메모리 — Socket.io로 동기화)

백엔드 프로세스의 인메모리 Map. **권위 소스는 서버**(Constitution IV).

### 2.1 Server-side: `Map<sessionId, Session>`

| Field | Type | 설명 |
|---|---|---|
| `sessionId` | `string` | 서버가 발급(예: nanoid). 전역 유일. |
| `nickname` | `string` | 사용자 입력(빈 문자열 거부). 중복 허용 — sessionId로 구분. |
| `cursor` | `{ x: number; y: number } \| null` | 마지막 알려진 커서. null = 캔버스 밖. |
| `socketId` | `string` | Socket.io 내부 식별자(연결 종료 감지용). |

**라이프사이클**:
- `connect` → 임시 엔트리(sessionId만, nickname 비어 있음). `presence:join` 메시지가 와야 활성화.
- `presence:join` 수신 → nickname 검증 → 엔트리 완성 → `presence:joined` 브로드캐스트 + 본인에게 `presence:roster` 전송.
- `cursor:update` 수신 → `cursor` 필드 갱신 → 본인 제외 브로드캐스트 (`cursor:broadcast`).
- `disconnect` → 엔트리 제거 → `presence:left` 브로드캐스트 + Y.Doc의 `inProgressStrokes.delete(sessionId)`.

### 2.2 클라이언트 측: `roster: Map<sessionId, RemoteSession>`

| Field | Type | 설명 |
|---|---|---|
| `sessionId` | `string` | 원격 사용자 ID. |
| `nickname` | `string` | 표시명. |
| `cursor` | `{ x: number; y: number } \| null` | 원격 커서 위치. 최근 `cursor:broadcast` 로 갱신. |

본인 sessionId는 roster에서 제외(자기 자신 커서는 표시 안 함).

---

## 3. Validation rules

| 규칙 | 적용 위치 |
|---|---|
| nickname 비어 있으면 `presence:join` 거부 (FR-001) | 서버 측 `presence:join` 핸들러 |
| sessionId는 서버만 발급 | 서버 측 `connect` 핸들러 |
| Stroke `points.length >= 2` (점 하나는 스트로크가 아님) | 클라이언트 측 `mouseup` 핸들러 |
| Shape `w > 0 && h > 0` | 클라이언트 측 생성 핸들러 |
| StickyNote `text.length <= 5000` (DoS 방지) | 클라이언트 측 입력 핸들러 |

---

## 4. Relationships

```
Session (1) ──< Stroke (N)        # authorSessionId
Session (1) ──< Shape (N)         # authorSessionId
Session (1) ──< StickyNote (N)    # authorSessionId
Session (1) ── (0..1) inProgressStroke   # key = sessionId
```

세션이 disconnect되어도 해당 세션이 만든 완료된 객체(Stroke/Shape/StickyNote)는 Y.Doc에 남는다. `inProgressStroke`만 정리된다.

---

## 5. 시퀀스 (주요 흐름)

### 5.1 입장

```
Client                           Server
  │                                 │
  │── HTTP GET / ─────────────────▶ │  (frontend 정적 파일)
  │                                 │
  │── Socket.io connect ──────────▶ │  → 임시 sessionId 부여
  │                                 │
  │── 'presence:join'(nickname) ──▶ │  → nickname 검증 → 완성된 Session 등록
  │                                 │  → 'presence:joined'(sessionId,nickname) all
  │ ◀────────── 'presence:roster' ──│
  │                                 │
  │── y-websocket connect ────────▶ │  → 현재 Y.Doc 상태 sync
  │ ◀──────── Yjs sync messages ────│
  │                                 │
```

### 5.2 펜 스트로크 (스트리밍 + 완료)

```
Client                           Server (Y.Doc)
  │                                 │
  │── mousedown ──────────────────▶ │
  │                                 │
  │  inProgressStrokes.set(sessionId, partial)
  │ ── Y update ──────────────────▶ │ broadcast to others
  │                                 │
  │  (50ms 디바운스 동안 mousemove)
  │  partial.points.push({x,y,t})
  │ ── Y update ──────────────────▶ │ broadcast to others
  │                                 │
  │── mouseup ────────────────────▶ │
  │                                 │
  │  Y.transaction:
  │    strokes.push([finalStroke])
  │    inProgressStrokes.delete(sessionId)
  │ ── Y update ──────────────────▶ │ broadcast to others
```

### 5.3 단절 → 재연결 (Discard-on-disconnect)

```
Client                           Server
  │ × (네트워크 단절)                │
  │                                 │
  │  로컬: input lock, Y.Doc 변경 차단
  │                                 │
  │── socket.io disconnect ───────▶ │  → 'presence:left' broadcast
  │                                 │  → Map<sessionId> 제거
  │                                 │  → Y.Doc.inProgressStrokes.delete(sessionId)
  │                                 │
  │  (재연결 대기)
  │── reconnect ──────────────────▶ │
  │                                 │
  │  로컬 Y.Doc 폐기 → 새 Y.Doc 또는 서버 sync로 완전 대체
  │── 'presence:join'(nickname) ──▶ │  → 새 sessionId 발급
```
