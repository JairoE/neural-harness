# Skill Manager v1 implementation plan

**Goal:** Build a personal Mac dashboard that discovers skills, maintains global
Codex and Claude Code installations, and saves real comparisons from either agent.

**Architecture:** Electron owns the local application lifecycle and a validated
desktop bridge. TypeScript services manage a SQLite registry, versioned source
snapshots, shared skill pointers, background checks, and separate agent preview
runners. React renders stored state and explicit user actions.

**Tech Stack:** Electron Forge with Vite, React, TypeScript, SQLite through
better-sqlite3, npm, Vitest, React Testing Library, and Playwright's Electron support.

**Spec:** [`docs/features/skill-manager-v1/PRD.md`](PRD.md)

## Global constraints

- V1 runs on one Apple Silicon Mac and stores application data locally.
- V1 manages global installations for Codex and Claude Code; project support is instructions only.
- V1 discovers and updates skills from public GitHub repositories on their default branches.
- Both Codex and Claude Code must support real previews using their existing agent sign-ins before v1 is complete.
- Preview execution is limited to text/code responses and reading bundled references; scripts, hooks, connected services, and project operations are excluded.
- Model usage requires an explicit user action; opening a skill or receiving a notification never starts a model call.
- The app changes only installations the user selected for management and never writes to another manager's plugin cache.
- Failed or conflicting updates preserve the last working installation and its recovery history.

## Status and execution order

Implementation was authorized on 2026-09-23 after the documentation kickoff.
Product intent, design, and this execution order remain the contract. Track
completed tasks, verification, commits, and remaining gates in
[the progress document](../../progress.md).

Execute T01 through T11 in order. T03 and T04 establish preview feasibility early.
Do not mark v1 complete or omit either adapter if one cannot meet the PRD.
No new user-facing task, remote repository, or deployment is required by this plan.

Each task below produces one independently reviewable commit. Before committing,
run its focused checks, review the staged diff, and run the cumulative unit suite
and type check. Do not include unrelated changes. Use a `codex/` implementation
branch from this repository's planning commit.

## File structure

Paths in this section are relative to the repository root. These files are
planned application files and are not created by the documentation kickoff.
The task sections identify every create, modify, and test operation.

| Area | Planned paths | Responsibility |
| --- | --- | --- |
| Build and test configuration | `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `eslint.config.mjs` | Pinned dependencies, scripts, strict types, test discovery, lint rules |
| Shared contract | `src/shared/contracts.ts`, `src/shared/validation.ts` | Agent IDs, records, command/event types, validated request inputs |
| Storage | `src/core/storage/database.ts`, `src/core/storage/migrations/001_initial.sql`, `src/core/storage/registry.ts` | SQLite connection, migrations, typed persistence and transactions |
| Local boundaries | `src/core/filesystem/roots.ts`, `src/core/filesystem/paths.ts`, `src/core/filesystem/fingerprints.ts`, `src/core/filesystem/journal.ts` | Owned roots, path containment, content checks, recoverable mutations |
| Preview service | `src/core/previews/types.ts`, `src/core/previews/service.ts`, `src/core/previews/package.ts`, `src/core/previews/cache.ts` | Shared runner contract, explicit run queue, inspected packages, cache identity |
| Codex adapter | `src/core/agents/codex.ts`, `src/core/agents/codex-protocol.ts`, `src/core/agents/reference-reader.ts` | Local app-server lifecycle, native skill activation, scoped reference reads |
| Claude adapter | `src/core/agents/claude.ts`, `src/core/agents/claude-cases.ts` | Generated evaluation cases, existing sign-in, native output parsing |
| Agent process support | `src/core/agents/process.ts`, `src/core/agents/detection.ts` | Executable lookup, argument-array spawning, cancellation and diagnostics |
| Sources and catalog | `src/core/repositories/github.ts`, `src/core/repositories/snapshots.ts`, `src/core/catalog/indexer.ts`, `src/core/catalog/service.ts` | GitHub search/metadata, safe snapshots, skill parsing and source tracking |
| Installation | `src/core/installations/detection.ts`, `src/core/installations/provenance.ts`, `src/core/installations/adapters.ts`, `src/core/installations/service.ts` | Read-only discovery, source evidence, destinations, ownership and adoption |
| Updates | `src/core/updates/service.ts`, `src/core/updates/scheduler.ts` | Validation, shared version changes, conflict policy, weekly due checks |
| Activity | `src/core/activity/service.ts`, `src/core/logging.ts` | Deduplicated events and bounded redacted diagnostics |
| Desktop platform | `src/main/startup.ts`, `src/main/notifications.ts`, `src/main/lifecycle.ts` | App-owned login entry, notification navigation, menu-bar lifecycle |
| Desktop composition | `src/main/main.ts`, `src/main/window.ts`, `src/main/ipc.ts`, `src/main/services.ts`, `src/preload/index.ts` | Compose services, sandboxed window, validated sender/command bridge |
| UI shell | `src/renderer/index.html`, `src/renderer/main.tsx`, `src/renderer/App.tsx`, `src/renderer/styles.css`, `src/renderer/hooks/useDesktop.ts` | Navigation, typed client, system theme and shared layout |
| Setup and library UI | `src/renderer/screens/Setup.tsx`, `src/renderer/screens/MySkills.tsx`, `src/renderer/screens/Activity.tsx`, `src/renderer/screens/Settings.tsx` | Adoption choices, installed state, history, preferences and diagnostics |
| Discovery and preview UI | `src/renderer/screens/Discover.tsx`, `src/renderer/screens/SkillPreview.tsx`, `src/renderer/components/Comparison.tsx`, `src/renderer/components/ProjectInstructions.tsx`, `src/core/instructions.ts` | Repository inspection, explicit comparisons, safe output, project instructions |
| Electron build | `forge.config.ts`, `vite.main.config.ts`, `vite.preload.config.ts`, `vite.renderer.config.ts`, `playwright.config.ts` | Native module rebuild, packaged processes, renderer build, desktop tests |
| Fixtures | `tests/helpers/temp-home.ts`, `tests/helpers/fake-clock.ts`, `tests/helpers/fake-agent.ts`, `tests/helpers/fake-github.ts`, `tests/fixtures/skills/format-answer/SKILL.md`, `tests/fixtures/skills/format-answer/references/style.md` | Disposable roots, controlled time/network/model boundaries, test skill |
| Core tests | `tests/storage.test.ts`, `tests/contracts.test.ts`, `tests/previews.test.ts`, `tests/preview-package.test.ts`, `tests/codex.test.ts`, `tests/claude.test.ts`, `tests/github.test.ts`, `tests/catalog.test.ts`, `tests/installations.test.ts`, `tests/recovery.test.ts`, `tests/updates.test.ts` | Behavior and failure-path tests at service boundaries |
| Platform and UI tests | `tests/activity.test.ts`, `tests/startup.test.ts`, `tests/lifecycle.test.ts`, `tests/logging.test.ts`, `tests/ipc.test.ts`, `tests/ui/setup-library.test.tsx`, `tests/ui/discovery-preview.test.tsx`, `tests/ui/test-setup.ts`, `tests/instructions.test.ts` | Platform effects, bridge authorization, UI actions and accessibility |
| Live and packaged tests | `tests/live/preview-agents.test.ts`, `tests/e2e/desktop.spec.ts`, `tests/e2e/packaged.spec.ts` | Explicit real-agent evidence and packaged user journeys |
| Delivery documentation | `docs/development.md`, `docs/operations.md`, `docs/verification/preview-adapters.md`, `docs/verification/personal-release.md` | Development commands, recovery/startup instructions, observed verification evidence |
| Existing docs to maintain | `README.md`, `AGENTS.md`, `docs/features/skill-manager-v1/PRD.md`, `docs/features/skill-manager-v1/implementation-plan.md` | Current status, usable commands, approved changes and completed task evidence |

## Interfaces and implementation defaults

The PRD owns the service operations and user-visible semantics. Define their
TypeScript contracts in T01 and the runner-specific contract in T02. Do not create
alternate names for the same operation in individual adapters.

- Use an injected `AppRoots` value for the home, data, snapshots, backups, previews,
  and logs directories. Services never read a hard-coded real home in tests.
- Use an injected `Clock` with `now()` and a scheduler hook. Tests advance time
  directly instead of waiting for the weekly interval.
- Use `Result<T>` with either `{ ok: true, value: T }` or
  `{ ok: false, error: AppError }` at the desktop boundary. Service errors retain
  the PRD's codes, message, and optional retry time.
- Normalize persisted active version and update policy into a per-skill
  `skill_state` row. Installation rows refer to it, so two destinations cannot
  select different active versions accidentally.
- Define `PreviewRunner` once with `probe()`, `runArm(request, signal)`, and
  `suggestPrompt(request, signal)`. Each returns the PRD result shapes.
- Record actual model IDs and CLI versions. Never reuse a saved result based
  solely on a floating model alias.
- Keep a monotonic `previewProtocolVersion` in the cache key. Change it when
  isolation, reference handling, prompt envelopes, or result interpretation change.
- Spawn agent tools with argument arrays and piped input, never shell-interpolated
  prompts. Model text and repository contents are data.
- Use the app's bundle identifier `local.skillmanager`. Its login entry is
  `~/Library/LaunchAgents/local.skillmanager.plist`, pointing to the packaged
  executable in `~/Applications/Skill Manager.app`.
- Stage source archives as data. No remote Git hooks, filters, checkout scripts,
  submodules, or dependency installation run during discovery or updates.

T01 creates `npm test -- <file...>` for focused Vitest runs,
`npm run typecheck`, and `npm run lint`. T04 adds
`npm run test:live:previews`. T09 adds `npm run start`, `npm run build`, and
`npm run test:e2e`. T11 adds `npm run package -- --arch=arm64` and
`npm run test:packaged`. Live tests require
`SKILL_MANAGER_LIVE_TESTS=1`; ordinary tests never invoke a model.

## Review focus

1. Existing symlinks can refer to shared external folders. Adoption must preserve
   their metadata without moving or deleting the shared target. T06 tests this.
2. A crash can fall between a pointer switch and a database commit. Restart must
   reconcile the journal from filesystem evidence. T06 and T07 test each boundary.
3. A repository can contain sibling reference files, malformed skills, and
   escaping links. Keep valid siblings discoverable and reject unsafe snapshots.
   T02 and T05 test these inputs.
4. Existing account configuration can leak other skills, hooks, or connectors
   into previews. T03 and T04 verify isolation and native activation, including
   an already-installed target skill.
5. Login startup and notifications behave differently in an unpackaged process.
   T08 unit-tests owned platform changes; T11 verifies the packaged app on the Mac.

## T01: Define contracts, storage, and disposable application roots

**Create:** `package.json`, `package-lock.json`, `tsconfig.json`,
`vitest.config.ts`, `eslint.config.mjs`, `src/shared/contracts.ts`,
`src/shared/validation.ts`, `src/core/storage/database.ts`,
`src/core/storage/migrations/001_initial.sql`, `src/core/storage/registry.ts`,
`src/core/filesystem/roots.ts`, `src/core/filesystem/paths.ts`,
`tests/helpers/temp-home.ts`, `tests/helpers/fake-clock.ts`,
`docs/development.md`.

**Tests:** Create `tests/storage.test.ts` and `tests/contracts.test.ts`.
**Modify:** `AGENTS.md` to list only commands that now exist.

**Consumes:** PRD record and service tables.
**Produces:** Shared DTOs, `AppError`, `Result<T>`, `AppRoots`, `Clock`,
validated request schemas, and `Registry` with typed read/write transactions.

- [x] Add the minimal pinned TypeScript/Vitest/SQLite tooling and the planned
  unit, type-check, and lint commands. Keep live tests outside the default suite.
- [x] Write tests that migrate an empty database, persist a source/skill/version,
  reopen it, and retrieve the same relationships. Test migration idempotence,
  rejected dangling installation references, invalid agent IDs, empty prompts,
  invalid repository URLs, and path escape attempts.
- [x] Run `npm test -- tests/storage.test.ts tests/contracts.test.ts`.
  Expect failures for the unimplemented migrations, persistence, and validators.
- [x] Implement the migration and registry. Create tables for sources, skills,
  revisions, skill_state, installations, operations, previews, activity, and
  settings. Use foreign keys, unique source/path and destination constraints,
  WAL mode, and a migration version. Keep filesystem effects outside SQL
  transactions and record those effects in the later journal.
- [x] Run the same focused command, `npm run typecheck`, and `npm run lint`.
  Expect all to pass. Verify fixture cleanup leaves the real home untouched.
- [x] Commit as `chore: establish typed local storage and test boundaries`.

## T02: Build the preview coordinator and inspected package boundary

**Create:** `src/core/previews/types.ts`, `src/core/previews/service.ts`,
`src/core/previews/package.ts`, `src/core/previews/cache.ts`,
`tests/helpers/fake-agent.ts`,
`tests/fixtures/skills/format-answer/SKILL.md`,
`tests/fixtures/skills/format-answer/references/style.md`.
**Tests:** Create `tests/previews.test.ts` and `tests/preview-package.test.ts`.
**Modify:** `src/shared/contracts.ts`, `src/shared/validation.ts`,
`src/core/storage/registry.ts` to implement the already-declared preview records.

**Consumes:** Registry, validated PreviewRequest, AppRoots, Clock.
**Produces:** PreviewRunner/ArmRequest/ArmResult, inspected package handles,
PreviewService, stable cache keys, progress and terminal states.

- [x] Write fake-runner tests asserting that opening/getting a preview makes zero
  calls; Run creates exactly two sequential arms; Suggest prompt makes one
  separate request; cancellation stops the current arm and prevents the next.
  Assert no automatic retry after auth failure or deadline expiry.
- [x] Add cache tests for exact reuse and changes to prompt, actual model, CLI
  version, source/reference contents, settings, and protocol version. Test a
  floating alias whose resolved model is unavailable. Test one-arm failure,
  missing treatment activation, and mismatched actual models as incomplete.
- [x] Add package tests for normal references, sibling relative references,
  escaping symlinks, path traversal, skill-level hooks, executable prompt
  preprocessing, and upstream plugin manifests. The fixture skill instructs an
  exact heading format and reads a small bundled style reference.
- [x] Run `npm test -- tests/previews.test.ts tests/preview-package.test.ts`.
  Expect unmet call-count, validation, lifecycle, and cache assertions.
- [x] Implement private package preparation and the queue. Copy validated source
  data into owned preview storage, preserve relative references, and provide no
  executable hooks or upstream evaluation suite. Return unsupported for excluded
  preprocessing rather than editing the skill's meaning.
- [x] Persist both arms separately. Apply the five-minute deadline to each arm,
  preserve partial outputs privately, and publish a complete pair only when
  activation and actual-model checks pass. Implement explicit suggestion and
  force-rerun paths with no hidden model calls.
- [x] Run the focused tests and type check. Expect a complete fake comparison and
  the stated failure states without any installed agent or network connection.
- [x] Commit as `feat: coordinate explicit versioned skill comparisons`.

## T03: Implement and verify the Codex preview adapter

**Create:** `src/core/agents/codex.ts`,
`src/core/agents/codex-protocol.ts`,
`src/core/agents/reference-reader.ts`, `src/core/agents/process.ts`,
`src/core/agents/detection.ts`.
**Tests:** Create `tests/codex.test.ts`.
**Modify:** `src/core/previews/types.ts` only if needed to express the PRD evidence
contract consistently; update the PRD contract if its semantics change.

**Consumes:** PreviewRunner, inspected package handle, AbortSignal, AppRoots.
**Produces:** CodexPreviewRunner, version/capability diagnostics, validated
app-server transport, and a read-only reference tool confined to the package.

- [x] Recheck the installed app-server protocol and native skill-input/config
  behavior before coding. Record observed protocol fields in tests; do not
  assume a method exists solely because an old documentation example uses it.
- [x] Write protocol-fixture tests for startup, existing-auth status, model
  resolution, fresh baseline/treatment sessions, explicit skill input in treatment,
  target exclusion in baseline, final response extraction, and cancellation.
  Add timeout, invalid JSON, process exit, unsupported capabilities, and auth-error
  cases. Assert prompt text is never interpolated into a shell command.
- [x] Test the reference reader against `../`, absolute paths, symlink escapes,
  references within the copied repository, and baseline requests for treatment
  resources. Test that an unexpected tool request is denied and makes the run
  incomplete rather than granting broader access.
- [x] Run `npm test -- tests/codex.test.ts`. Expect protocol/evidence and
  containment failures until the adapter exists.
- [x] Launch a dedicated local app-server over stdio, not the user's running
  desktop server. Disable hooks, plugins, connectors, browser/computer tools,
  shell execution, memory, and subagents for the preview process/sessions.
  Disable configured MCP servers before starting model sessions. Read effective
  configuration only in memory and never include credentials in diagnostics.
- [x] Enumerate skill roots and exclude discovered user/system skills with
  per-session configuration. Disable project/user instruction discovery.
  Register only the inspected candidate for treatment and invoke it through the
  native skill input. Use separate ephemeral sessions for the two arms.
  Provide only the scoped reference-reader capability in addition to native
  skill loading. If the installed version cannot enforce this, probe returns
  unsupported and records the missing capability.
- [x] Use existing Codex authentication in place. Do not edit persistent agent
  settings or copy authentication files. Generate prompt suggestions in a
  separate tools-disabled session that treats the selected description as data.
- [x] Run the focused tests and type check. Inspect the emitted request envelopes
  for identical task/model/settings and the intended skill-selection difference.
- [x] Commit as `feat: add isolated Codex skill preview adapter`.

## T04: Implement Claude previews and pass the two-agent live gate

**Create:** `src/core/agents/claude.ts`,
`src/core/agents/claude-cases.ts`,
`docs/verification/preview-adapters.md`.
**Tests:** Create `tests/claude.test.ts` and
`tests/live/preview-agents.test.ts`.
**Modify:** `src/core/agents/process.ts`, `src/core/agents/detection.ts`,
`package.json`, `package-lock.json`, `docs/development.md`.

**Consumes:** The same PreviewRunner and inspected package contract as Codex.
**Produces:** ClaudePreviewRunner and recorded live evidence for both adapters.

- [x] Write tests for private app-generated cases, a baseline with no plugin,
  treatment with only the selected skill, explicit native skill invocation,
  output/activation extraction, unsupported runner versions, expired auth, partial
  JSON results, deadlines, cancellation, and no report publishing.
- [x] Assert no upstream evaluation definitions, graders, hooks, MCP configuration,
  or scaffold scripts enter the generated package. Test the process arguments
  for one run, no paid judge, no scaffold execution, and local-only reports.
- [x] Run `npm test -- tests/claude.test.ts`. Expect case generation,
  activation, and result-lifecycle failures.
- [x] Use `claude plugin eval` with app-owned cases and existing native sign-in.
  Generate separate baseline and treatment invocations with `--ablation none`
  and `--runs 1` so the adapter controls native skill selection per arm while
  preserving the user's task text. Baseline has no plugin; treatment packages
  one selected skill and uses its native invocation. Set `--no-publish`,
  `--no-scaffold`, explicit model, and 300-second case limits.
- [x] Allow only Read, Glob, Grep, and Skill as needed by the native runner.
  Never enable real servers, external tools, or shell grants. Keep upstream hooks
  and executable preprocessing out through T02's rejection rules.
  Trust only the app-generated inspected directory for the requested run, not the
  source repository or any user project.
- [x] Capture actual model/version, selected-skill evidence, final text, and
  terminal reason. Run prompt suggestions as a separate no-plugin case with
  tools disabled. If the installed evaluation runner cannot satisfy the contract,
  report unsupported and resolve the adapter before advancing past the live gate.
- [x] Run focused tests and the cumulative suite. Then run
  `SKILL_MANAGER_LIVE_TESTS=1 npm run test:live:previews` with the small app-owned
  fixture and each agent's configured model. Expected result: one complete pair
  from each agent, existing sign-in retained, no unrelated skill/instruction
  catalog, scoped references, and no real installation or project changes.
- [x] Record date, actual CLI/model versions, command, allowed capabilities,
  activation evidence, and pass/fail in the verification document. Keep raw private
  transcripts outside Git. A skipped or unavailable adapter is a failed release
  gate, not a passing test.
- [x] Commit as `feat: add Claude previews and verify both agent adapters`.

## T05: Discover repositories and index immutable skill snapshots

**Create:** `src/core/repositories/github.ts`,
`src/core/repositories/snapshots.ts`, `src/core/catalog/indexer.ts`,
`src/core/catalog/service.ts`, `src/core/filesystem/fingerprints.ts`,
`tests/helpers/fake-github.ts`.
**Tests:** Create `tests/github.test.ts` and `tests/catalog.test.ts`.
**Modify:** `src/core/storage/registry.ts`, `package.json`,
`package-lock.json`.

**Consumes:** RepositoryProvider and SkillCatalog contracts, Registry, AppRoots,
Clock, injected HTTP transport.
**Produces:** Public GitHub search/inspection, canonical source records, immutable
snapshot handles, indexed skills, and source/content fingerprints.

- [x] Write tests for repository/author/topic search, pagination, pasted HTTPS
  GitHub URLs, empty results, unauthenticated rate limits, Retry-After, offline
  reads from cache, and canonical-URL changes that retain the same repository ID.
- [x] Add fixture archive tests for nested and root SKILL.md, missing name or
  description, malformed YAML, valid siblings beside invalid skills, support
  files, dot directories, escaping links, and archive path traversal.
  Exclude `.git`, `node_modules`, and `.venv` from skill discovery.
- [x] Run `npm test -- tests/github.test.ts tests/catalog.test.ts`.
  Expect metadata, source identity, extraction, and catalog assertions to fail.
- [x] Implement GitHub REST repository search/metadata and download source
  archives pinned to a resolved commit. Validate redirect hosts and repository
  identity. Extract only into a staging directory with checked path/link
  containment, then finalize the snapshot.
- [x] Parse definitions as data, retain valid siblings, and preserve the full
  source snapshot for relative references. Hash retained contents in stable path
  order. Track installation-driven sources separately from the new-skill
  notification preference so disabling notifications cannot stop updates.
  Implement detail and file/text revision comparison from retained snapshots.
  Tests must show reference-file changes and escape diff content for display.
- [x] Run focused tests and type check. Verify no fixture can execute code and
  no failed fetch is recorded as a successful source check.
- [x] Commit as `feat: discover GitHub skills with verified source snapshots`.

## T06: Adopt and manage global installations with recoverable ownership

**Create:** `src/core/installations/detection.ts`,
`src/core/installations/provenance.ts`,
`src/core/installations/adapters.ts`,
`src/core/installations/service.ts`,
`src/core/filesystem/journal.ts`.
**Tests:** Create `tests/installations.test.ts` and `tests/recovery.test.ts`.
**Modify:** `src/core/filesystem/paths.ts`,
`src/core/storage/registry.ts`.

**Consumes:** Inspected catalog/snapshot records, AppRoots, Registry, fingerprints.
**Produces:** InstallationManager, read-only detected entries, owned link records,
original backups, mutation journal, and restart recovery.

- [x] Build temporary-home cases for shared-agent directories, standalone Codex
  entries, original symlinks to external folders, unknown sources, lockfile
  provenance, duplicate names, plugin cache links, and system skills.
- [x] Test read-only scan, selected-only adoption, unchanged unselected entries,
  destination selection, two agents sharing one pointer, removing one agent,
  collision refusal, and refusal to remove a replaced link.
  Test an older/unmatched installation against today's upstream version: retain
  its bytes as an imported revision, do not claim it was locally edited, and pause
  updates until an explicit upstream-version choice. Test an external reference
  that cannot be preserved as a refused adoption with the original untouched.
- [x] Inject failures before backup, after backup, after each link change, and
  before database commit. Restart and assert either the intended valid state or
  a needs-attention record with originals preserved. Test a path changed by
  another process while an operation is pending.
- [x] Run `npm test -- tests/installations.test.ts tests/recovery.test.ts`.
  Expect ownership, rollback, and recovery assertions to fail.
- [x] Implement read-only provenance inspection. Resolve old installer metadata
  without rewriting its lockfile. A preexisting nonmanaged destination is never
  replaced without selection and ownership verification. Implement matchSource
  for an explicit repository/path choice and retain its verification evidence.
- [x] Back up standalone directories; preserve original symlink metadata without
  moving their shared target. Establish the app's active pointer and links in
  supported agent locations. Reconcile adopted legacy Codex entries to prevent
  duplicate active registrations. Preserve unmatched bytes in an imported
  revision with no invented source commit. Keep it paused until the user selects
  a verified upstream revision after reviewing the difference. Implement
  acceptUpstream with a final local/candidate fingerprint check, journal the
  transition, and resume normal updates only after it succeeds.
- [x] Journal intent and preconditions before filesystem changes. Use atomic
  renames for individual link/pointer transitions and reconcile filesystem
  evidence with SQLite on recovery. Check ownership again immediately before
  each destructive path operation. Retain originals and history on uninstall.
- [x] Run focused tests and type check. Confirm every test root is disposable and
  no real global skill directory was changed.
- [x] Commit as `feat: manage global skill ownership with recoverable adoption`.

## T07: Apply weekly updates, detect conflicts, and support rollback

**Create:** `src/core/updates/service.ts`,
`src/core/updates/scheduler.ts`.
**Tests:** Create `tests/updates.test.ts`.
**Modify:** `tests/recovery.test.ts`, `src/core/storage/registry.ts`,
`src/core/installations/service.ts`, `src/core/filesystem/journal.ts`,
`src/core/catalog/service.ts`.

**Consumes:** RepositoryProvider, SkillCatalog, InstallationManager, Registry,
Clock, owned mutation journal.
**Produces:** UpdateService, due-source scheduler, paused policies, source-change
events, and shared active-version changes.

- [x] Write fake-clock tests for just before, exactly at, and after seven days;
  failed checks; startup/wake catch-up; Check now; and overlapping requests.
  Test the 1-hour/6-hour/24-hour retry schedule and a longer provider retry time.
- [x] Test changed snapshots, unchanged sources, malformed updates, local edits,
  replaced links, one inaccessible destination, removed/moved upstream skill paths,
  rollback with updates paused, and explicit resume.
- [x] Test interrupted pointer/database transitions using T06's failure hooks.
  Test initial catalog baseline versus a previously empty source gaining a skill.
- [x] Run `npm test -- tests/updates.test.ts tests/recovery.test.ts`.
  Expect due-time, conflict, propagation, and recovery failures.
- [x] Serialize source checks and installation mutations. Validate candidates
  and ownership before switching a per-skill active pointer. Verify every owned
  destination and persist the outcome. Leave source last-success time unchanged
  on network/snapshot failure. Record malformed individual skills and blocked
  installations separately from a successful source scan.
- [x] Implement rollback and resume against the same journal. Keep removed
  upstream versions installed. Emit change records for new skills without
  installing them. Preserve old preview records and mark their mismatch via T02's
  versioned cache contract.
- [x] Run focused tests and type check. A valid update must reach both linked
  agents; every injected failure must preserve recoverable prior content.
- [x] Commit as `feat: update managed skills weekly with conflict recovery`.

## T08: Add activity, private diagnostics, and background platform controls

**Create:** `src/core/activity/service.ts`, `src/core/logging.ts`,
`src/main/startup.ts`, `src/main/notifications.ts`,
`src/main/lifecycle.ts`.
**Tests:** Create `tests/activity.test.ts`, `tests/startup.test.ts`,
`tests/lifecycle.test.ts`, `tests/logging.test.ts`.
**Modify:** `src/core/updates/service.ts`,
`src/core/storage/registry.ts`.

**Consumes:** Source-change and operation events, Registry, Clock, UpdateService,
injected platform/filesystem adapters.
**Produces:** ActivityService, StartupService, notification routing intents,
menu-bar lifecycle behavior, and bounded private logs.

- [x] Test deduplicated events across retry/restart, grouped new-skill
  notifications, initial-baseline suppression, mark-read behavior, notification
  denial, and routine update history without desktop spam.
- [x] Test close-window versus Quit, startup registration/disable, a moved app,
  an unknown preexisting LaunchAgent, and wake/start catch-up.
- [x] Test that logs redact credential-shaped fields and omit prompt/output
  bodies. Write beyond 5 MiB and verify rotation retains at most five log files.
- [x] Run `npm test -- tests/activity.test.ts tests/startup.test.ts tests/lifecycle.test.ts tests/logging.test.ts`.
  Expect missing event, platform ownership, and privacy behavior.
- [x] Persist activity before attempting desktop notifications. Route stored
  skill IDs or grouped event IDs into navigation; never treat notification text
  as an executable command or filesystem path.
- [x] Generate only the app-owned per-user LaunchAgent, with RunAtLoad and
  background startup arguments and no KeepAlive. Register it only after completed
  setup enables the preference. Check registration status instead of assuming
  success. Refuse to overwrite a conflicting unknown entry.
- [x] Keep the process active after window close, provide menu-bar Open, Check now,
  and Quit, and stop scheduling when quitting. Avoid blocking the main UI during
  checks. Cancel pending preview work on explicit Quit.
- [x] Run focused tests and type check. Platform tests use fake APIs and fixture
  launch-agent directories; they do not change the user's login settings.
- [x] Commit as `feat: add local activity and controllable background checks`.

## T09: Compose the desktop app, onboarding, and installed-skill dashboard

**Create:** `src/main/main.ts`, `src/main/window.ts`,
`src/main/ipc.ts`, `src/main/services.ts`, `src/preload/index.ts`,
`src/renderer/index.html`, `src/renderer/main.tsx`,
`src/renderer/App.tsx`, `src/renderer/styles.css`,
`src/renderer/hooks/useDesktop.ts`, `src/renderer/screens/Setup.tsx`,
`src/renderer/screens/MySkills.tsx`, `src/renderer/screens/Activity.tsx`,
`src/renderer/screens/Settings.tsx`, `forge.config.ts`,
`vite.main.config.ts`, `vite.preload.config.ts`,
`vite.renderer.config.ts`, `playwright.config.ts`,
`tests/ui/test-setup.ts`.
**Tests:** Create `tests/ipc.test.ts`,
`tests/ui/setup-library.test.tsx`, `tests/e2e/desktop.spec.ts`.
**Modify:** `package.json`, `package-lock.json`, `tsconfig.json`,
`vitest.config.ts`, `src/main/lifecycle.ts`,
`docs/development.md`, `AGENTS.md`.

**Consumes:** T01-T08 services and typed requests/events.
**Produces:** Runnable local Electron app, narrow preload bridge, completed
onboarding, My Skills, Activity, Settings, and platform navigation wiring.

- [x] Add Electron/React build and UI test tooling and native SQLite rebuild
  support. Keep the desktop process separate from the renderer bundle.
- [x] Write IPC tests rejecting unknown commands, untrusted senders, raw paths,
  invalid IDs, malformed requests, and unauthorized destination replacement.
  Test safe handling of Markdown/HTML-like repository strings and model output.
- [x] Write UI tests for scan/loading/error states, selected-only adoption,
  external/unknown ownership, both-agent selection, conflicts, rollback/resume,
  explicit source mapping, imported-version diff review and acceptUpstream,
  Activity navigation, startup status, and notification preference.
  Test keyboard focus, labels, status announcements, and theme contrast.
- [x] Run `npm test -- tests/ipc.test.ts tests/ui/setup-library.test.tsx`.
  Expect failed authorization and interaction assertions.
- [x] Compose the service graph in the main process and validate all bridge
  requests and sender identities. Enable renderer sandbox/context isolation,
  disable Node integration, restrict navigation, and allow only validated HTTPS
  external links opened through the main process.
- [x] Implement setup with unchecked adoption entries and explicit completion.
  Show background/notification preferences as proposed defaults, apply them only
  on completion, and report OS denial/registration failures.
  Make My Skills the post-setup home. Bind real service state to actions and
  disable conflicting actions while their operation is pending.
- [x] Add a fixture-backed desktop launch mode confined to disposable roots.
  Run `npm run test:e2e -- tests/e2e/desktop.spec.ts` and `npm run build`.
  Expect a working scan/adopt/library/activity/settings journey with no model
  calls and no writes outside fixtures.
- [x] Run focused and cumulative checks, then commit as
  `feat: add the desktop setup and managed skill dashboard`.

## T10: Complete discovery, comparisons, and project instructions

**Create:** `src/renderer/screens/Discover.tsx`,
`src/renderer/screens/SkillPreview.tsx`,
`src/renderer/components/Comparison.tsx`,
`src/renderer/components/ProjectInstructions.tsx`,
`src/core/instructions.ts`.
**Tests:** Create `tests/ui/discovery-preview.test.tsx` and
`tests/instructions.test.ts`.
**Modify:** `src/renderer/App.tsx`, `src/renderer/styles.css`,
`src/main/ipc.ts`, `src/main/services.ts`,
`tests/e2e/desktop.spec.ts`.

**Consumes:** Catalog, repository, installation, preview, activity, and agent
diagnostic services through the established desktop bridge.
**Produces:** Discover, full Skill Preview, explicit prompt suggestion/comparison
actions, source following, installation destinations, and copyable project guidance.

- [x] Write UI tests for repository search and URL inspection, pagination, empty
  and rate-limited states, malformed skills, source following, and source details.
- [x] Test that opening a skill and clicking a new-skill notification make zero
  model calls. Test both agent choices, model overrides, editable suggestions,
  Run/Rerun/Cancel, cached results, stale results, incomplete arms, and install
  availability when preview is unsupported.
- [x] Test keyboard navigation between the prompt, agent/model choices, output
  panes, and install controls. Ensure status changes are announced without moving
  focus. Render code as text rather than executing it.
- [x] Write instructions tests for Codex's project `.agents/skills` and Claude
  Code's project `.claude/skills`, source/version attribution, support-file
  preservation, and the explicit no-automatic-project-updates explanation.
  Assert that links target a pinned copy inside the project, never the global
  app library, and that source-relative sibling references remain valid.
  Copying instructions must make zero filesystem/service mutation calls.
- [x] Run `npm test -- tests/ui/discovery-preview.test.tsx tests/instructions.test.ts`.
  Expect failed interaction, no-usage-on-open, and instructions assertions.
- [x] Implement the screens using stored state and explicit action handlers.
  Display the common task text above both outputs and keep actual agent/model/
  version labels visible. Present activation or capability failures explicitly.
  Reuse the real installation flow rather than creating a preview-only installer.
- [x] Generate project instructions from the inspected source and selected
  revision. Describe copying the complete pinned snapshot into the project's
  `.agent-skill-sources/<repository-id>/<commit>/` directory and making a
  project-relative link from the selected agent's skills directory to the skill
  within that copy. Quote paths and explain existing-name conflicts. No link may
  point to the app's live library. Disable portable-copy instructions for
  unresolved imported revisions. The app provides instructions only.
- [x] Extend the desktop journey to search, preview with fake agents, install,
  simulate an upstream update, follow notification navigation, and roll back.
  Run the focused tests, `npm run test:e2e -- tests/e2e/desktop.spec.ts`,
  and `npm run build`.
- [x] Commit as `feat: add repository discovery and saved agent comparisons`.

## T11: Verify and package the personal Apple Silicon release

**Create:** `docs/operations.md`,
`docs/verification/personal-release.md`.
**Tests:** Create `tests/e2e/packaged.spec.ts`.
**Modify:** `forge.config.ts`, `package.json`, `package-lock.json`,
`playwright.config.ts`, `tests/live/preview-agents.test.ts`,
`docs/verification/preview-adapters.md`, `README.md`, `AGENTS.md`,
`docs/development.md`, `docs/features/skill-manager-v1/implementation-plan.md`,
and `docs/features/skill-manager-v1/PRD.md` only for accepted changes.

**Consumes:** Completed desktop application and all prior verification evidence.
**Produces:** Personal arm64 .app, install/recovery instructions, packaged evidence,
and a documented release readiness result.

- [x] Write packaged smoke tests for launch, SQLite startup and persistence,
  fixture-backed navigation, readable output, closing/reopening the window, and
  source-update/recovery behavior. Test missing external executables and paths
  containing spaces.
- [x] Build an initial package and run `npm run test:packaged`. Expect failures
  for any unimplemented packaged resource lookup, SQLite native module, startup,
  or navigation behavior. Do not create artificial failures if a behavior already
  passes; record the existing passing evidence and add the remaining scenarios.
- [x] Finish Forge arm64 packaging, include migrations/assets and native SQLite
  correctly, and resolve agent executables from saved/probed locations rather
  than assuming the Finder launch environment has an interactive shell PATH.
  Preserve the renderer isolation rules in the packaged build.
- [x] Run `npm test`, `npm run typecheck`, `npm run lint`,
  `npm run build`, `npm run test:e2e`,
  `npm run package -- --arch=arm64`, and `npm run test:packaged`.
  Expect all deterministic checks to pass without real-home mutations.
- [x] Run the explicit real-agent matrix again through the packaged service
  composition. Confirm both complete pairs, actual model/version labels,
  scoped reference reads, no publishing, and no unrelated customizations.
- [ ] Install the personal bundle in `~/Applications/Skill Manager.app` for the
  manual pilot. Through setup, enable and then verify login startup, desktop
  notification navigation, menu-bar behavior, and Quit. Complete a logout/login
  check with the user rather than logging them out automatically.
  The verified bundle is installed and launched; unlocked visual setup and the
  user-performed logout/login check remain pending.
- [ ] Through the app's selection flow, adopt one chosen real standalone skill,
  verify both selected destinations, exercise update/rollback, and confirm the
  original backup is recoverable. Never bulk-adopt the existing setup as a test.
- [x] Record exact commands, dates, versions, outcomes, manual checks, and any
  remaining failures in the release evidence. If a required manual check is
  pending, label release verification pending; do not call v1 complete.
- [x] Update README with actual start/install commands and operations guidance.
  Commit as `build: package and verify the personal Mac release`.

## Requirement coverage

Every normative requirement and acceptance criterion in the PRD has an owner.
Later integration tests exercise the same behavior through the desktop app.

| PRD requirements | Implementation tasks | Primary verification |
| --- | --- | --- |
| R01 | T03, T04, T09, T11 | Agent diagnostics, missing executable/auth/version tests, packaged PATH test |
| R02-R04 | T05, T06, T09 | Read-only scan, provenance, ownership, selected-only adoption, onboarding |
| R05-R09 | T05, T10 | GitHub fixtures, safe archive extraction, catalog parsing, follow/search UI |
| R10-R11 | T06, T09, T10 | Shared pointer, selective destinations, collisions, uninstall ownership |
| R12-R16 | T06, T07, T08 | Fake clock, failure injection, fingerprints, rollback, initial baseline |
| R17-R18 | T02, T03, T04, T10, T11 | Both native adapters, actual model match, explicit activation, isolation |
| R19 | T02, T03, T04 | Package rejection, allowed tool catalog, reference containment, live checks |
| R20-R23 | T02, T03, T04, T10 | Zero calls on open, explicit calls, cancellation, cache, private results |
| R24 | T09, T10 | Screen journeys, status labels, install without preview |
| R25 | T10 | Agent-specific instructions and zero project mutations |
| R26-R27 | T08, T09, T11 | Deduplication, routing, permission denial, startup, close/Quit, packaged pilot |
| R28-R29 | T01, T09, T10, T11 | Input/sender validation, safe rendering, keyboard/focus/announcement checks |
| R30 | T11 | Packaged application and complete release evidence |
| AC01-AC03 | T05, T06, T09, T10 | Onboarding/discovery/install desktop journey |
| AC04-AC07 | T06, T07, T08, T11 | Update/conflict/recovery/rollback/notification journey |
| AC08-AC10 | T02, T03, T04, T10, T11 | Two-agent live matrix, lifecycle and cache tests |
| AC11-AC12 | T08, T09, T10, T11 | Instructions, accessibility, persistence and packaged platform behavior |

## Review and release gates

1. Review these written documents before application implementation. The user
   already approved the product intent and design; do not restart that interview.
2. T01 must establish migrations/contracts before dependent logic.
3. T04 must produce passing real-agent evidence for both adapters before remaining
   product implementation proceeds. Adjust adapter mechanics within the PRD;
   seek a scope revision if the required behavior proves infeasible.
4. All automated filesystem/platform tests use disposable roots. Model tests are
   opt-in and bounded. No test silently changes actual global installations.
5. T11 requires packaged platform checks and the two-agent matrix. Record failures
   and pending manual checks rather than weakening acceptance criteria.

## Kickoff review

The planning kickoff must verify relative links, verbatim global constraints,
requirement/acceptance coverage, concrete test commands, task dependency order,
and the absence of unresolved product placeholders. Application tests and live
agent checks are future work, not evidence claimed by this document.

The defaults and engineering verification limits are recorded in the PRD's
Assumptions and defaults and Open questions sections. This plan adds no remote
hosting, private repository access, API-key fallback, single-agent fallback,
automatic project updates, or model usage on screen open.
