# Implementation progress

Updated: 2026-09-23.

## Resume here

The user authorized implementation through all planned phases, atomic commits,
and separate pull requests. Follow the existing feature PRD and T01–T11 plan.
Do not repeat the product interview. Do not bypass the T04 two-agent live gate.

Current task: T04 is complete; begin T05 repository discovery and immutable
catalog snapshots on a new short-lived branch stacked on `codex/agent-previews`.
Current branch: `codex/agent-previews`, stacked on `codex/preview-coordinator`.
The remote main branch still contains only the initial commit. The first PR will
include the approved planning documents and T01 foundation. Later PRs will stack
on their predecessor unless it has been merged. No automatic merge is assumed.

## Task ledger

| Task | Status | Evidence / next action |
| --- | --- | --- |
| T01 Storage and contracts | Complete | 13 tests pass; typecheck/lint pass; npm audit reports zero vulnerabilities |
| T02 Preview coordinator | Complete | 29 cumulative tests; typecheck/lint pass; no live calls |
| T03 Codex adapter | Complete | 0.156.1 live pair passed with `gpt-6-astra`; installed 0.148.0 is unsupported and unchanged |
| T04 Claude adapter and live gate | Complete | 50 deterministic tests and the two-agent live matrix pass; Claude 2.1.270 resolved `claude-sonnet-5` |
| T05 GitHub and catalog | Pending | Start repository search, intake, immutable snapshots, and recursive skill indexing |
| T06 Ownership and recovery | Pending | Disposable-home tests required |
| T07 Weekly updates | Pending | Shared pointer and conflict/recovery tests required |
| T08 Activity and platform | Pending | Fake platform APIs until packaged pilot |
| T09 Desktop dashboard | Pending | Electron/React service composition |
| T10 Discovery and preview UI | Pending | Explicit calls only; project instructions only |
| T11 Personal release | Pending | Packaged checks, two-agent evidence, user-assisted login check |

## Checks and boundaries

- No real installations, authentication files, login entries, or plugin caches changed.
- Codex live verification used the app-owned fixture, existing ChatGPT sign-in,
  one bounded baseline/treatment pair, and no installation or project writes.
  Claude Code 2.1.270 also completed a bounded baseline/treatment pair through
  native sign-in with resolved model `claude-sonnet-5`. Routine tests use fake
  agents. See `docs/verification/preview-adapters.md`.
- Available and passing: `npm test`, `npm run typecheck`, `npm run lint`.
  Desktop build and launch are not implemented yet.
- Personal release remains incomplete until all PRD acceptance criteria are verified.

## Commit and PR ledger

- `f452eb9`: approved requirements and implementation plan, existing kickoff.
- T01 review caught stale SQL relationship columns on record updates. A failing
  regression test reproduced it; updates now maintain constraints and JSON together.
- `e0f6f6a`: T01 storage foundation. PR [#1](https://github.com/JairoE/neural-harness/pull/1).
- T02: explicit comparisons, private inspected packages, fingerprints, cancellation,
  terminal partial text, and exact cache identity. The fingerprint helper planned
  for T05 was introduced here because T02 needs whole-snapshot identity.
- T03: Codex app-server protocol, process cancellation, executable diagnostics,
  scoped reference reads, native skill input, and isolation configuration. The
  system Codex 0.148.0 rejected the configured model. A repository-local 0.156.1
  check passed without modifying the system CLI or copying authentication files.
  Baseline used no skill or references. Treatment proved native activation and
  read `references/style.md`, producing the fixture's required output markers.
- T04 implementation: private app-generated Claude cases, isolated plugin-eval
  arguments, free transcript graders, bounded local trace parsing, explicit
  model/version and activation evidence, no-tool suggestions, and terminal-state
  handling. The live matrix revalidated Codex but Claude's stripped-environment
  auth probe returned signed out. Resume by completing Claude Code `/login` and
  rerunning the exact matrix documented in `docs/verification/preview-adapters.md`.
- `8e85aa7`: isolated Claude preview adapter and deterministic lifecycle tests.
  Draft PR [#3](https://github.com/JairoE/neural-harness/pull/3) contains the
  Codex and Claude adapters.
- `a01caec`: accept the native evaluator's nullable success fields and sealed,
  privately owned temporary trace; the final two-agent matrix passes.
- This document is updated with each implementation checkpoint. Inspect `git log`
  for exact commit IDs and the current working tree before resuming after interruption.

## Working method

Use one-shot-app in plan-honoring mode, Agent Skills incremental implementation,
test-driven development, and git workflow. Implement tasks sequentially, record
failing tests before behavior changes, then run focused and cumulative checks.
Review each staged change before committing. Keep private live transcripts out of Git.
