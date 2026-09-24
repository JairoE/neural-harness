# Implementation progress

Updated: 2026-09-24.

## Resume here

The user authorized implementation through all planned phases, atomic commits,
and separate pull requests. Follow the existing feature PRD and T01–T11 plan.
Do not repeat the product interview. Do not bypass the T04 two-agent live gate.

Current task: resume PR stack review batch 1 (#1). The second invocation ran
rounds 7-12 and again hit the six-round cap without two consecutive clean
rounds; every candidate raised after round 8 was refuted. B1-05 is dispositioned
as accepted residual risk. The #1 fixes have not yet been merged into #10
(`codex/personal-release`): an automated permission check blocked that local
merge, so the user must merge `codex/discovery-previews` into this branch before
the stack is consistent. Review details and all seen findings are in
`docs/reviews/pr-stack-review.md` and `docs/reviews/batch-1.md`. Do not start
batch 2 until batch 1 converges or the user explicitly accepts its convergence
status. The user-assisted T11 login, notification, menu-bar, and selected
real standalone-skill pilot checks also remain pending separately.
Current branch: `codex/personal-release`, stacked on `codex/discovery-previews`.
The remote main branch still contains only the initial commit. The first PR will
include the approved planning documents and T01 foundation. Later PRs will stack
on their predecessor unless it has been merged. No automatic merge is assumed.

## Task ledger

Review checkpoint: #1 fixes `3614d9d`, `6eab7a3`, `fe880fc`, `9af2708`,
`6e3f9e6`, and `8c487ee` were forward-merged and pushed through #9
(`codex/discovery-previews` at `0ffb82a`). #10 has the first four only; merging
`codex/discovery-previews` into it is pending. #5 keeps its stricter
`containedEntryPath` backup guards. The propagated #9 tree passed 121
deterministic tests and typecheck on 2026-09-24. Ad hoc package signing failed
earlier on generated Finder metadata in this synced Desktop workspace; package
verification must be repeated before release approval. The exact next batch is
batch 1 continuation, PR #1.

| Task | Status | Evidence / next action |
| --- | --- | --- |
| T01 Storage and contracts | Complete | 13 tests pass; typecheck/lint pass; npm audit reports zero vulnerabilities |
| T02 Preview coordinator | Complete | 29 cumulative tests; typecheck/lint pass; no live calls |
| T03 Codex adapter | Complete | 0.156.1 live pair passed with `gpt-6-astra`; installed 0.148.0 is unsupported and unchanged |
| T04 Claude adapter and live gate | Complete | 50 deterministic tests and the two-agent live matrix pass; Claude 2.1.270 resolved `claude-sonnet-5` |
| T05 GitHub and catalog | Complete | 66 cumulative tests; GitHub intake, safe immutable snapshots, recursive catalog, and escaped revision diffs pass |
| T06 Ownership and recovery | Complete | 83 cumulative tests; disposable-home adoption, ownership, imported versions, and interruption recovery pass |
| T07 Weekly updates | Complete | 95 cumulative tests; due scheduling, retry backoff, serialized mutations, conflict pauses, rollback, events, and recovery pass |
| T08 Activity and platform | Complete | 104 cumulative tests; deduplicated activity, grouped routes, private logs, startup ownership, and lifecycle pass |
| T09 Desktop dashboard | Complete | 107 cumulative tests; arm64 build and fixture-backed desktop setup/navigation journey pass |
| T10 Discovery and preview UI | Complete | 112 cumulative tests; explicit fake-agent comparison, install, update alert, project instructions, and rollback desktop journey pass |
| T11 Personal release | MVP available; manual gate pending | 114 tests, signed ZIP, packaged persistence journey, and packaged two-agent matrix pass; bundle installed; user-assisted login and selected-skill pilot remain |

## Checks and boundaries

- No real skill installation, authentication file, login entry, or plugin cache
  changed. The verified app bundle was installed in `~/Applications`; first launch
  created only app-owned local state.
- Codex live verification used the app-owned fixture, existing ChatGPT sign-in,
  one bounded baseline/treatment pair, and no installation or project writes.
  Claude Code 2.1.270 also completed a bounded baseline/treatment pair through
  native sign-in with resolved model `claude-sonnet-5`. Routine tests use fake
  agents. See `docs/verification/preview-adapters.md`.
- The pre-review release checkpoint passed `npm test`, `npm run typecheck`,
  `npm run lint`, `npm run build`, `npm run test:e2e`,
  `npm run package -- --arch=arm64`, `npm run test:packaged`, and the explicit
  packaged two-agent matrix. This review's later build attempt reached signing
  and failed on generated Finder metadata; see the batch 1 record.
- The usable MVP is available. Full v1 release verification remains pending until
  the user-assisted pilot checks in `docs/verification/personal-release.md` pass.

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
  handling. After native Claude sign-in, the live matrix passed for Codex CLI
  0.156.1 with `gpt-6-astra` and Claude Code 2.1.270 with `claude-sonnet-5`, as
  recorded in `docs/verification/preview-adapters.md`.
- `8e85aa7`: isolated Claude preview adapter and deterministic lifecycle tests.
  Draft PR [#3](https://github.com/JairoE/neural-harness/pull/3) contains the
  Codex and Claude adapters.
- `a01caec`: accept the native evaluator's nullable success fields and sealed,
  privately owned temporary trace; the final two-agent matrix passes.
- T05: public GitHub search and URL inspection use numeric repository identity,
  persistent offline results, bounded responses, documented rate-limit backoff,
  and validated redirect hosts. Commit-pinned archives extract into staging with
  checksum, size, entry, path, and link checks before immutable finalization.
  The catalog keeps root, nested, hidden, and malformed skill rows, excludes
  dependency metadata directories, retains all support files, verifies stored
  fingerprints, and escapes bounded revision comparisons for display.
- `b2b9c89`: public GitHub repository search, inspection, paging, and cache.
- `1f0022e`: commit-resolved archive capture and safe immutable snapshots.
- `204daa4`: recursive catalog indexing and retained-snapshot comparisons.
- `391e4e2`: T05 verification and execution-plan checkpoint. PR
  [#4](https://github.com/JairoE/neural-harness/pull/4) is stacked on the preview
  adapter PR.
- T06: read-only scans classify shared, legacy, unknown, external, system, and
  plugin-managed entries without rewriting another installer's lockfile. Explicit
  adoption backs up directories or original symlink metadata, moves both agents
  through one stable active pointer, and retains unmatched bytes as an imported,
  paused revision. The mutation journal verifies path ownership before each
  change, switches version pointers atomically, and restores interrupted work
  only when filesystem evidence still matches; otherwise it preserves backups
  and records `needs-attention`.
- `c4730bb`: read-only global installation and provenance detection.
- `03e2d86`: selected adoption, shared owned pointers, backups, and removal.
- `f610c78`: interruption recovery and reviewed upstream acceptance.
- `4885bd7`: atomic managed pointer replacement and pointer recovery.
- `a60d4b6`: plugin-managed and replaced links remain external.
- `6853e2c`: imported revisions remain paused across later destinations.
- `42d8838`: T06 verification and execution-plan checkpoint. PR
  [#5](https://github.com/JairoE/neural-harness/pull/5) is stacked on the GitHub
  catalog PR.
- T07: source checks run once per in-flight job, become due after seven days,
  retry after 1, 6, then 24 hours, and honor longer provider limits. Successful
  candidates update one shared active pointer after verifying stored snapshots
  and every owned destination. Local edits, replaced or inaccessible links,
  malformed definitions, and upstream removal preserve the working version and
  pause that skill. Rollback and reviewed resume use the same journal. Catalog
  baselines suppress initial noise while later additions create deduplicated
  activity records without installing them.
- `fbc0684`: due scheduling, retry state, source checks, and managed updates.
- `e1bfea7`: interrupted update recovery across the shared pointer.
- `c984fb4`: catalog inspection establishes the notification baseline.
- `6e0e21d`: source checks and installation mutations share one operation lock.
- `6bbaa45`: T07 verification and execution-plan checkpoint. PR
  [#6](https://github.com/JairoE/neural-harness/pull/6) is stacked on the
  installation ownership PR.
- T08: persisted activity deduplicates by change identity before any notification
  attempt. New skills from the same update job are grouped across repositories;
  stored IDs drive navigation while routine updates remain notification-free.
  Diagnostics redact credential fields, omit prompt/output content, and retain at
  most five 5 MiB files. Login startup requires the app's ownership marker, uses
  RunAtLoad plus `--background` without KeepAlive, and reports actual registration.
  Window close hides to the menu bar; explicit Quit stops checks and cancels
  pending preview work.
- `7618dae`: persisted activity and safe notification routes.
- `99fa52b`: bounded redacted local diagnostics.
- `5c1cb82`: owned login startup and background lifecycle controls.
- `55d67c7`: grouped notifications across multi-repository update jobs.
- `8bca10c`: strict ownership marker for startup entries.
- `4fc2ccb`: exact 5 MiB log-rotation verification.
- `4ce4f67`: T08 verification and execution-plan checkpoint. PR
  [#7](https://github.com/JairoE/neural-harness/pull/7) is stacked on the weekly
  updates PR.
- T09: setup presents detected global skills unchecked, blocks externally owned
  entries, requires explicit source mapping for unknown origins, and applies the
  proposed background preferences only when setup completes. The sandboxed
  renderer receives a narrow validated bridge with no raw filesystem paths.
  My Skills exposes paused/imported state, reviewed upstream acceptance,
  rollback, Activity, and actual startup status. The main process composes
  persistent services, weekly checks, notifications, navigation, and strict
  HTTPS-only external opening. SQLite migrations are bundled into the app and
  the native module is rebuilt for arm64. A fixture-backed Electron journey
  completes setup and navigates My Skills, Activity, and Settings without model
  calls or real-home writes.
- `bbd9902`: strict stored-ID desktop command boundary.
- `81044f0`: accessible setup, library, activity, and settings interface.
- `4723183`: sandboxed Electron composition, build, and desktop journey.
- `122f0cc`: T09 verification and execution-plan checkpoint. PR
  [#8](https://github.com/JairoE/neural-harness/pull/8) is stacked on the activity
  platform PR.
- T10: Discover searches public GitHub metadata, inspects immutable repository
  snapshots before listing skills, displays malformed entries, follows new-skill
  alerts, and paginates through the validated bridge. Skill Preview never calls
  a model on open; Suggest, Run, and Rerun are explicit. Saved comparisons show
  the common task, actual model/version, both escaped outputs, incomplete states,
  and cache status. Installation remains available independently of preview
  support. Pure project guidance creates a pinned project copy for either agent
  and never links to the app's live library. The expanded fixture desktop journey
  covers search, inspect, follow, fake-agent comparison, two-agent install,
  project guidance, upstream update, activity notification, and rollback.
- `f17b06a`: portable, source-attributed project skill instructions.
- `6ed2d29`: validated discovery, installation, and preview desktop operations.
- `b6b5ed7`: discovery, comparison, install, update, and rollback interface and journey.
- `48f7643`: T10 verification and execution-plan checkpoint. PR
  [#9](https://github.com/JairoE/neural-harness/pull/9) is stacked on the desktop
  dashboard PR.
- T11: Finder-safe executable resolution uses saved and common absolute paths;
  the packaged journey proves launch, SQLite restart persistence, readable
  comparison output, paths with spaces, close-to-menu-bar behavior, and missing
  executable diagnostics. Forge includes native arm64 SQLite, ad hoc signs the
  app, and verifies the ZIP after clean extraction. The packaged Codex and Claude
  live matrix passes. The signed app is installed at
  `~/Applications/Skill Manager.app`; manual login and selected-skill pilot checks
  remain recorded as pending.
- `41a5716`: packaged agent executable discovery and saved-path composition.
- `c222c04`: packaged Apple Silicon journey, native SQLite inclusion, signed ZIP,
  and clean-extraction verification.
- `df719e6`: personal MVP operations and release evidence. PR
  [#10](https://github.com/JairoE/neural-harness/pull/10) is stacked on the
  discovery and previews PR.
- This document is updated with each implementation checkpoint. Inspect `git log`
  for exact commit IDs and the current working tree before resuming after interruption.

## Working method

Use one-shot-app in plan-honoring mode, Agent Skills incremental implementation,
test-driven development, and git workflow. Implement tasks sequentially, record
failing tests before behavior changes, then run focused and cumulative checks.
Review each staged change before committing. Keep private live transcripts out of Git.
