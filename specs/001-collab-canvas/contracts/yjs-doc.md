# Contract: Y.Doc Layout

**Date**: 2026-05-21 | **Feature**: 001-collab-canvas

본 문서는 클라이언트와 서버가 공유하는 단일 `Y.Doc`("whiteboard")의 컬렉션 계약을 정의한다. 상세 필드는 [data-model.md](../data-model.md) §1 참조. 본 문서는 **공개 인터페이스로서의 키 이름과 트랜잭션 패턴**을 기록한다.

타입 source-of-truth: [shared/protocol/yjs-doc.ts](../../../shared/protocol/yjs-doc.ts)(구현 시 생성).

## y-websocket 연결

- 백엔드 엔드포인트: `ws://<host>/yjs/whiteboard` (path: `/yjs`, doc name: `whiteboard`)
- 인증: 없음(MVP).
- 재연결: 클라이언트가 명시적으로 disconnect → reconnect 했을 때, 로컬 Y.Doc은 **새로 만들어지거나 서버 sync 메시지로 완전히 대체된다**(FR-017, R4).

---

## 최상위 컬렉션

| 키 | Yjs 타입 | 용도 | 변경 패턴 |
|---|---|---|---|
| `strokes` | `Y.Array<Stroke>` | 완료된 펜 스트로크 시퀀스 | append-only (`strokes.push([stroke])`) |
| `inProgressStrokes` | `Y.Map<string, StrokePartial>` | 그리는 중 스트로크(key = sessionId) | set/update/delete |
| `shapes` | `Y.Map<string, Shape>` | 사각형/원형 도형(key = shape id) | set/update (이동), 삭제는 MVP 외 |
| `stickyNotes` | `Y.Map<string, StickyNote>` | 포스트잇(key = note id) | set/update, 삭제는 MVP 외 |

---

## 트랜잭션 규칙

### 스트로크 완료 (in-progress → completed)

같은 트랜잭션 내에서 원자적으로 이동해야 한다. 그렇지 않으면 다른 클라이언트가 잠시 "양쪽에 있는 상태"를 본다.

```ts
doc.transact(() => {
  strokes.push([finalStroke]);
  inProgressStrokes.delete(sessionId);
});
```

### 도형/포스트잇 이동

단일 `Y.Map.set` 호출로 충분(Yjs CRDT가 동시 이동을 결정적으로 머지 — FR-012):

```ts
shapes.set(id, { ...prev, x: newX, y: newY });
```

전체 객체를 다시 set 하므로 부분 필드 머지는 의미가 없다. MVP에서는 단순화를 위해 전체 교체. (향후 필드 단위 머지가 필요해지면 `Y.Map<id, Y.Map<field, value>>` 중첩 구조로 전환 검토.)

### 텍스트 편집

`stickyNote.text`는 일반 `string`(`Y.Text` 아님). 따라서 동시 편집 시 LWW 의미(마지막 set이 이김). MVP는 동시 텍스트 편집을 지원하지 않는다.

---

## Awareness

본 프로젝트는 **Yjs Awareness API를 사용하지 않는다**(R2). presence/cursor는 Socket.io로 분리.

Yjs Awareness가 자동으로 생성하는 awareness state는 의도적으로 무시(빈 상태 유지).

---

## 단절 시 정리 책임 (Server)

서버가 클라이언트의 Socket.io disconnect를 감지하면, 해당 sessionId에 대해 다음 트랜잭션을 실행한다:

```ts
doc.transact(() => {
  inProgressStrokes.delete(sessionId);
});
```

`strokes`/`shapes`/`stickyNotes`의 완료된 객체는 남긴다.

---

## 메시지 프로토콜

y-websocket 표준 메시지(sync step1/step2/update, awareness)를 그대로 사용. 본 프로젝트는 별도 메시지 타입을 추가하지 않는다.

---

## 버전

본 계약은 v1. Y.Doc 구조 변경은 `shared/protocol/yjs-doc.ts`의 키 상수와 함께 SemVer 주석으로 관리.
