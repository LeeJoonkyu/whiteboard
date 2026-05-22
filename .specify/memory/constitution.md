<!--
Sync Impact Report
==================
Version change: 1.0.0 → 1.1.0 (2026-05-21)
Bump rationale: MINOR — Principle V wording materially expanded to allow
  CRDT use when backed by a mature, off-the-shelf library (Yjs). No principle
  removed; intent of YAGNI preserved (self-implemented CRDT/OT still banned).
Modified principles:
  - V. Progressive Simplicity (YAGNI) — clarified scope (library use vs.
    custom algorithm implementation).
Added principles: (none)
Removed principles: (none)
Added/removed sections: (none)
Templates requiring updates:
  - ✅ no change needed: .specify/templates/plan-template.md
      Constitution Check still applies; Yjs use must be acknowledged in
      plan.md as "library-backed, not self-implemented" to pass V.
  - ✅ no change needed: .specify/templates/tasks-template.md / spec-template.md
Deferred TODOs: (none)
-->

<!--
Sync Impact Report
==================
Version change: (none) → 1.0.0
Bump rationale: Initial ratification (MAJOR=1, MINOR=0, PATCH=0).
Modified principles: (none) — initial draft
Added principles:
  - I. Strict Frontend / Backend Separation
  - II. Modularity
  - III. Test-First (NON-NEGOTIABLE)
  - IV. Authoritative Real-Time State
  - V. Progressive Simplicity (YAGNI)
Added sections:
  - Technology & Real-Time Constraints
  - Development Workflow
  - Governance
Removed sections: (none)
Templates requiring updates:
  - ⚠ pending: .specify/templates/plan-template.md
      Constitution Check section is a generic placeholder ("[Gates determined
      based on constitution file]"). When /speckit-plan runs, the gates should
      be expanded with explicit checks tied to each principle (esp. III & IV).
      No autoedit applied — left to /speckit-plan to materialize per-feature.
  - ⚠ pending: .specify/templates/tasks-template.md
      Line 12 states "Tests are OPTIONAL — only include them if explicitly
      requested in the feature specification." This directly conflicts with
      Principle III (Test-First NON-NEGOTIABLE). Reword to "Tests are MANDATORY
      per constitution Principle III" when generating tasks for this project,
      or override at the per-feature tasks.md level. No autoedit applied to keep
      the upstream spec-kit template intact.
  - ✅ no change needed: .specify/templates/spec-template.md
      Spec template is principle-agnostic (user stories, acceptance scenarios,
      success criteria) and already supports the constitution.
  - ✅ no change needed: .specify/templates/checklist-template.md
      Not principle-bound; remains as-is.
  - n/a: .specify/templates/commands/ (directory does not exist in this install)
Runtime guidance:
  - CLAUDE.md at project root references "current plan"; no constitution link
    needed yet. Re-evaluate when the first feature plan is created.
Deferred TODOs: (none)
-->

# Whiteboard Constitution

## Core Principles

### I. Strict Frontend / Backend Separation
프론트엔드는 UI 렌더링과 캔버스 그리기에만 책임을 진다. 백엔드는 WebSocket 통신과 상태 관리(권위적 상태 소스)에만 책임을 진다. 비즈니스 로직은 어느 한쪽에 명확히 귀속되며 양쪽에 중복 구현하지 않는다. 클라이언트는 백엔드 상태의 뷰일 뿐, 자체 진실 소스를 갖지 않는다.

*Testable:* 각 모듈의 책임 경계는 의존성 그래프로 검증 가능 (frontend → backend는 WebSocket 메시지로만, 역참조 금지).

### II. Modularity
각 기능은 독립적으로 교체 가능한 모듈로 작성한다. 모듈 간 결합은 명시적 인터페이스(메시지 타입, 함수 시그니처)를 통해서만 이루어지며, 한 모듈의 내부 구현 변경이 다른 모듈을 수정하게 만들지 않는다. 200줄을 넘는 파일은 분리 가능성을 재검토한다.

*Testable:* 각 모듈은 별도 import만으로 단위 테스트가 통과해야 한다.

### III. Test-First (NON-NEGOTIABLE)
기능 코드를 작성하기 전에 해당 기능의 테스트 가능성을 먼저 설계한다. 외부 의존성(WebSocket, 캔버스 DOM, 시간)은 처음부터 주입 가능한 형태로 만들어 단위 테스트가 가능하도록 한다. "나중에 테스트 추가" 패턴은 금지한다.

*Testable:* 모든 PR은 신규 코드에 대응하는 테스트를 포함해야 머지된다.

### IV. Authoritative Real-Time State
백엔드는 화이트보드 상태의 단일 권위 소스이며, 모든 변경은 백엔드를 거쳐 다른 클라이언트로 브로드캐스트된다. 클라이언트의 낙관적 업데이트는 허용하되, 백엔드 확인이 오면 무조건 백엔드 상태로 수렴해야 한다. 충돌 해결 규칙은 명시적으로 정의되며 묵시적 동작에 의존하지 않는다.

*Testable:* 두 클라이언트가 동시에 같은 객체를 수정하는 시나리오에 대해 결정적(deterministic) 결과를 내는 통합 테스트가 존재해야 한다.

### V. Progressive Simplicity (YAGNI)
처음부터 분산/스케일링/플러그인 시스템을 만들지 않는다. 실시간 도메인이라는 이유로 CRDT, 이벤트 소싱 같은 복잡한 패턴을 자체 구현하지 않는다. 단순한 구현이 실제 요구사항을 충족하지 못한다는 것이 증명되었을 때만 복잡성을 도입한다. 단, 이미 검증된 라이브러리(예: Yjs)를 도입하여 직접 구현해야 할 동기화 로직을 줄이는 경우는 "단순화"에 해당하므로 허용한다. 자체 CRDT/OT 알고리즘 구현은 여전히 금지한다.

*Testable:* 새 추상화/패턴 도입 PR은 "왜 현재 구현으로 부족한가" 또는 "어떤 검증된 라이브러리에 위임하는지"를 명시한 근거를 포함해야 한다.

## Technology & Real-Time Constraints

- 클라이언트–서버 통신은 WebSocket 프로토콜만 사용한다. 폴링 폴백을 도입하지 않는다.
- 백엔드 상태는 인메모리로 시작한다. 영속화 도입은 구체적 요구사항이 생긴 후 결정한다.
- 캔버스 렌더링은 직접 Canvas API 또는 SVG 중 하나로 통일한다. 두 방식을 혼용하지 않는다.
- 메시지 스키마(WebSocket 페이로드)는 별도 모듈로 분리되어 프론트엔드/백엔드 양쪽에서 import 된다.

## Development Workflow

- 모든 신규 기능: 테스트 작성 → 구현 → 리뷰 순서를 따른다.
- PR은 각 핵심 원칙에 대한 위반 여부를 self-check 한다(템플릿의 Constitution Check 사용).
- 원칙 위반이 불가피한 경우 plan.md의 Complexity Tracking 표에 사유를 기록한다.
- 코드 리뷰는 "기능 동작"보다 "원칙 준수"를 먼저 본다.

## Governance

Constitution supersedes all other practices. Amendments require documentation, approval, and a migration plan when existing code conflicts. All PRs and code reviews must verify compliance with the principles above. Complexity beyond the simplest viable implementation must be justified in writing. Use this file (`.specify/memory/constitution.md`) as the authoritative reference for runtime development guidance.

**Version**: 1.1.0 | **Ratified**: 2026-05-21 | **Last Amended**: 2026-05-21
