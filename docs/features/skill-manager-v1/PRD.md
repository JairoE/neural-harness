# Skill Manager v1 PRD

Status: written from the design approved in conversation on 2026-09-23.
Implementation status: in progress; see [progress](../../progress.md).

[Product PRD](../../product/PRD.md) |
[Implementation plan](implementation-plan.md) |
[Architecture decision](../../adr/0001-local-desktop-and-managed-library.md)

## Summary

Create a personal Mac desktop dashboard for discovering public GitHub skill
repositories, selecting global skills for Codex and Claude Code, and maintaining
those installations weekly. Offer saved comparisons of real text/code output
with and without a skill using either agent's existing sign-in.

## Problem and user value

The user has skills from multiple repositories and installation mechanisms.
Remembering the sources and keeping global installations current takes manual
work. The user also wants to hear about new skills from followed authors and see
evidence of a skill's effect before deciding to install it.

The main payoff is effortless upkeep. Discovery and previews are included in v1,
but preview availability must not block an otherwise valid installation.

## Goals

- Track source and version information for every installation the user adopts.
- Maintain one selected version of each skill across selected global agents.
- Apply routine upstream updates automatically and preserve recoverable history.
- Notify the user about new skills in followed repositories.
- Provide real, saved, agent-specific text/code comparisons on demand.

## Non-goals

- Automatic project installation or project-copy synchronization.
- Private repositories, GitLab, or other Git hosts.
- Windows, Linux, Intel Mac packaging, multi-computer sync, or team administration.
- Plugin lifecycle management, plugin hooks, or connected-service installation.
- Preview scripts, project operations, live websites, images, or documents.
- Skill authoring, automatic quality scores, public report hosting, or a marketplace.
- Public distribution, notarization, or remote hosting in the personal release.

## Global constraints

- V1 runs on one Apple Silicon Mac and stores application data locally.
- V1 manages global installations for Codex and Claude Code; project support is instructions only.
- V1 discovers and updates skills from public GitHub repositories on their default branches.
- Both Codex and Claude Code must support real previews using their existing agent sign-ins before v1 is complete.
- Preview execution is limited to text/code responses and reading bundled references; scripts, hooks, connected services, and project operations are excluded.
- Model usage requires an explicit user action; opening a skill or receiving a notification never starts a model call.
- The app changes only installations the user selected for management and never writes to another manager's plugin cache.
- Failed or conflicting updates preserve the last working installation and its recovery history.

## Users and primary flows

The first user is the repository owner, on their current Mac. Broader developer
distribution is a later release.

1. On first launch, detect the agents and inspect known global skill locations.
   Show origins, current destinations, duplicates, and ownership. The user chooses
   which standalone installations to adopt.
2. Search repositories by name, author, or topic, or paste a public GitHub URL.
   Open a repository, inspect its skills, and optionally follow new-skill activity.
3. Open a Skill Preview, choose an agent and model, enter or request a sample
   prompt, and explicitly run a comparison. Inspect both real outputs.
4. Select Codex, Claude Code, or both and install globally. Alternatively, open
   project-specific instructions.
5. Let weekly checks apply valid upstream changes. Review Activity, resolve an
   installation conflict, or roll back and pause a skill when needed.
6. Click a new-skill notification to open that skill's preview.

## Requirements

### Onboarding and ownership

- **R01:** Detect Codex and Claude Code independently. Show a missing executable,
  unsupported version, or missing sign-in as a separate state. A missing agent
  does not prevent browsing or managing the other agent.
- **R02:** Inspect `~/.agents/skills`, `~/.claude/skills`, and existing
  `~/.codex/skills` standalone entries. Resolve current symlinks and available
  provenance records, including `~/.agents/.skill-lock.json`. Scanning is read-only.
- **R03:** Classify entries as managed, standalone, unknown-origin, or externally
  managed. Exclude bundled/system skills and plugin caches from adoption. Show
  externally managed skills separately without claiming the app updates them.
- **R04:** Adopt only the standalone entries the user selects. Preserve original
  contents or link metadata before replacement. Unknown-origin entries require a
  verified repository and skill-path match before automatic updates are enabled.
  Adoption preserves the current skill bytes. If they cannot be matched to a
  verified upstream revision, record an imported revision and pause updates until
  the user reviews the difference and explicitly chooses an upstream version.

### Discovery and source tracking

- **R05:** Search public GitHub repositories by repository name, author, or topic,
  and accept an HTTPS GitHub repository URL. No GitHub login is required. Cache
  results, expose empty/error/rate-limited states, and respect retry timing.
- **R06:** Inspect a repository before claiming that it contains skills. Discover
  `SKILL.md` files and validate their nonempty name and description metadata.
  Show malformed definitions as unavailable with the reason.
- **R07:** Track the origin of every managed skill. Installing a skill tracks its
  repository and enables new-skill notifications for it by default. Following a
  repository without installing anything is supported. Turning off new-skill
  notifications does not stop updates for its installed skills.
- **R08:** Fetch immutable snapshots tied to source commits without executing
  repository code. Preserve supporting files and relative references inside the
  source snapshot. Reject path traversal and links escaping the snapshot.
  Do not run Git hooks, submodules, LFS filters, or package installers.
- **R09:** Identify a source by GitHub repository ID and a skill by that ID plus
  its repository-relative path. Keep the original URL and current canonical URL.
  Treat a moved skill path as a removed skill and a new skill; do not silently
  transfer an installation to a different path.

### Installation and updates

- **R10:** Store managed versions under the app's local data directory. Each
  selected agent destination links to the skill's stable active-version pointer.
  Use `~/.agents/skills` for new Codex installs and `~/.claude/skills` for Claude
  Code. Preserve source skill contents rather than rewriting them for another agent.
- **R11:** Let the user install into either supported agent or both, and remove
  one destination independently. Detect destination/name collisions and require
  an explicit resolution. Never overwrite an unrelated installation. Uninstall
  removes only links still owned by this app and retains recovery backups.
- **R12:** Check tracked repositories every seven days after their last successful
  check. Provide Check now. Check due sources after launch and resume from sleep.
  Do not run overlapping source checks or installation mutations.
- **R13:** Stage and validate updates before changing the active pointer. Journal
  the filesystem transition and database result so interruption is recoverable.
  Verify all managed destinations before reporting a skill as current.
- **R14:** Compare managed contents and destination links with recorded
  fingerprints before updates. Pause the affected skill on local edits, replaced
  links, or conflicts, preserve its working content, and show the exact affected
  locations. A network failure leaves it installed and reports a failed check.
- **R15:** Retain previous versions and support rollback. A rollback changes the
  shared active pointer and pauses automatic updates for that skill until Resume
  updates is selected. Preview results remain tied to their original versions.
- **R16:** Keep installed skills when upstream removes them and mark them removed
  upstream. Notify about new skills without installing them. The first successful
  repository scan establishes a baseline instead of announcing all existing skills.

### Previews

- **R17:** Let the user choose Codex or Claude Code for every comparison. Use the
  selected agent's existing sign-in. Offer its configured/default model and an
  explicit model override; record the actual resolved model. Neither agent is an
  optional release feature.
- **R18:** Run two fresh sessions with the same task text, actual model, and
  execution settings. The baseline excludes the target skill. The treatment
  explicitly loads it through that agent's native mechanism. Exclude unrelated
  personal instructions, skills, plugins, memory, and hooks from both sessions.
  Native skill-selection syntax may differ between the two requests, but the
  user's task text must remain identical.
- **R19:** Allow only text/code responses and reads of the skill's bundled
  references. Do not expose scripts, command execution, writes to project files,
  browser operations, external tools, or connected services. A skill that needs
  excluded capabilities produces a clear unsupported or incomplete preview.
  Validate executable preprocessing and hook declarations before starting.
- **R20:** Only Run comparison, Rerun, or Suggest prompt starts model usage.
  Suggest prompt returns an editable, task-focused prompt and never starts the
  comparison automatically. A comparison is one baseline and one treatment, run
  sequentially. Default to one comparison at a time and a five-minute deadline
  per arm. Provide cancellation and terminate the
  associated process/session. No automatic paid retries.
- **R21:** Render the actual final responses side by side with agent, model, skill
  version, and date. Mark missing skill activation, failures, cancellation, or
  mismatched resolved models as incomplete. Preserve available partial results
  without presenting them as a successful pair. Do not report a quality score.
- **R22:** Cache comparisons by skill/source content, agent ID and version, resolved
  model, task text, execution settings, and preview protocol version. Reuse only
  complete exact matches. Keep old results viewable and label them outdated when
  their inputs no longer match. Do not rerun on a source update or screen open.
- **R23:** Keep preview outputs locally and disable upstream report publishing.
  Pass authentication through the supported agent mechanism. Do not export,
  copy, or store login credentials in the app database or preview artifacts.

### Desktop experience

- **R24:** Provide My Skills as home, Discover, Skill Preview, Activity, and
  Settings. Show source, installed agents, active version, update policy, last
  check, and attention state for installed skills. Installation remains available
  when a preview is absent or unsupported.
- **R25:** Provide copyable project instructions for Codex and Claude Code using
  their supported project skill locations. Explain that project copies are
  independent and receive no automatic updates from this app. Generating or
  copying instructions must not create project files.
- **R26:** Store activity for updates, failures, conflicts, and new skills. New-skill
  desktop notifications open the matching preview. Deduplicate by source, skill,
  and detected change. Group multiple new skills from a check into one desktop
  notification that opens their Activity list. Keep routine successful updates in
  Activity. Notification denial does not disable the in-app record.
- **R27:** Closing the dashboard keeps the app in the menu bar. Expose launch at
  login and desktop-notification choices during setup. Default both choices on in
  the setup form, applying them only when the user completes setup. Explicit Quit
  stops checks; restart catches up. Show actual startup registration status.
- **R28:** Support keyboard navigation, visible focus, labeled controls, screen
  reader status announcements, system light/dark appearance, and readable code
  output. Provide loading, empty, offline, partial, and error states in each flow.
- **R29:** Restrict privileged desktop actions to known commands with validated
  inputs and sender identity. Treat repository metadata and output as untrusted
  display content. Never execute downloaded HTML or allow arbitrary shell/path
  arguments through renderer messages.
- **R30:** Package an Apple Silicon Mac application for personal installation.
  Verify startup, menu-bar behavior, notification navigation, and both preview
  adapters in the packaged build before declaring v1 complete.

## UX and content

My Skills distinguishes Up to date, Update paused, Local changes, Check failed,
Removed upstream, and Managed externally. These labels describe stored evidence,
not an assumption that an active agent conversation reloaded a changed file.

Show the prompt above the two output panes and keep the agent/model/version
labels visible. Before a first run, explain the comparison and provide the prompt
editor instead of displaying sample responses that could be mistaken for evidence.
Use Unsupported preview for a capability limit and Incomplete comparison when
one arm fails or cannot prove activation.

The installation action includes explicit agent checkboxes and the selected
destinations. For a collision, explain the occupying source and location. The
user can cancel or explicitly replace an app-managed installation after a backup;
an external installation must first be resolved by its owner.

Keep sample prompts independent of sales language about the skill. The prompt
suggestion action receives only the selected skill snapshot and the chosen agent.
It does not include unrelated projects, browsing history, or other skills.

## Data and API contract

### Persistent records

| Record | Required information |
| --- | --- |
| Source | GitHub repository ID, original/canonical URL, default branch, last successful commit/check, next check, notification preference, last error |
| Skill | Stable key, source ID, repository-relative path, name, description, discovery status |
| Revision | Revision ID, source ID, source/imported origin, source commit when known, snapshot root, content fingerprint, validation status, created time |
| Installation | Skill key, agent ID, destination path, expected link target, active revision, auto-update/pause state, ownership fingerprint, original backup |
| Operation | Operation ID, kind, intended filesystem changes, expected preconditions, recovery paths, pending/committed/recovered/needs-attention state |
| Preview | Request inputs, cache key, two arm states/outputs, actual model/agent version, activation evidence, timestamps, terminal reason |
| Activity | Stable event ID, source/skill references, event kind, change identity, unread state, timestamp |
| Settings | Setup completion, executable locations, model defaults, startup preference/status, notification preference |

Use SQLite migrations before application code relies on a new field. Store
snapshots, installation backups, and large preview artifacts in subdirectories
of `~/Library/Application Support/Skill Manager/`. Store their identifiers and
validated relative paths in SQLite. Do not garbage-collect retained revisions or
original backups in v1.

### Internal contracts

Use `AgentId = "codex" | "claude-code"`. IDs in desktop requests refer to stored
records; the renderer cannot choose arbitrary destination or snapshot paths.
All service failures carry a stable code, a user-readable message, and optional
retry time. Codes include `invalid_input`, `not_found`, `rate_limited`,
`offline`, `conflict`, `not_owned`, `unsupported`, `auth_required`,
`timeout`, `cancelled`, and `io_error`.

| Interface | Operations and result |
| --- | --- |
| RepositoryProvider | `search(query, cursor?)` returns repository results and cursor; `inspect(url)` returns source metadata; `snapshot(sourceId)` returns a validated immutable snapshot |
| SkillCatalog | `index(snapshotId)` returns discovered skills and validation errors; `list(filter)` and `detail(skillKey)` return catalog data; `compareRevisions(skillKey, fromId, toId)` returns a file/text diff; `follow(sourceId, notifyNewSkills)` changes source tracking |
| InstallationManager | `scan()` returns detected entries; `matchSource(entryId, sourceId, skillPath)` returns verified provenance evidence; `adopt(entryIds, agents)`, `install(skillKey, agents)`, `remove(skillKey, agents)`, `acceptUpstream(skillKey, revisionId)`, and `rollback(skillKey, revisionId)` return operation outcomes |
| UpdateService | `check(sourceIds?)` returns a job ID; `pause(skillKey)` and `resume(skillKey)` change policy; `recover()` resolves interrupted operations |
| PreviewRunner | `probe()` returns executable/version/auth/capability status; `runArm(request, signal)` returns output, actual model/version, activation evidence, and terminal status; `suggestPrompt(request, signal)` returns editable text |
| PreviewService | `run(request)` returns a job ID or exact cached result; `cancel(jobId)`, `get(jobId)`, and `suggestPrompt(request)` operate on explicit requests |
| ActivityService | `list(cursor?)`, `markRead(eventIds)`, and `publish(event)` persist and deduplicate activity |
| StartupService | `getStatus()` and `setEnabled(enabled)` read or change only the app-owned login startup entry |

Define a `PreviewRequest` with skill key, revision ID, agent ID, model selection,
task text, and `forceRerun`. The service resolves the model before accepting a
cache hit. If it cannot resolve an alias without a call, do not return an alias-only
cache hit. An `ArmRequest` adds baseline/treatment and validated snapshot handles.
Both arms use the resolved model and the same execution profile.

A snapshot handle identifies a stored Revision and includes its validated root
and fingerprint. `acceptUpstream` applies the explicitly reviewed upstream
revision to an imported skill through the normal journal and resumes updates.
It rejects a changed candidate or changed local contents instead of accepting an
unreviewed difference.

Desktop commands use these operations through a typed preload bridge. Only the
main process resolves filesystem paths and starts subprocesses. Progress events
carry job ID, phase, and non-sensitive status. No public HTTP server is required.

## Rules and edge cases

- A directory is eligible for adoption only when its ownership and source can be
  verified. Scan never turns an unknown origin into a guessed origin.
- An original symlink may point outside the app. Preserve the link's metadata;
  do not move or delete its shared target during adoption or uninstall.
- Reconcile legacy Codex entries during adoption so the migration does not leave
  duplicate active registrations. Keep backups outside all skill discovery roots.
- Do not infer local edits solely from a difference between installed contents
  and today's upstream version. They may be an older upstream release. Preserve
  unmatched contents as an imported revision with an unknown upstream commit.
  If adoption cannot preserve an existing external reference, leave the original
  installation unchanged and explain the unresolved dependency.
- Treat source snapshots as immutable. Recompute their fingerprints when checking
  for local edits. Hash the complete retained source snapshot conservatively so
  changes to sibling reference files also invalidate affected preview evidence.
- Stage every destination change before committing an operation. If one selected
  destination fails, recover or mark the operation partial with exact locations;
  never report all destinations current. Recovery never overwrites a path that
  changed ownership during the operation.
- Do not advance a source's successful-check time on a failed network or snapshot
  validation attempt. Individual malformed skills or blocked installations do not
  invalidate a successful source scan; report their own attention states.
  Automatic retries use 1 hour, 6 hours, then 24 hours, honoring a longer
  provider Retry-After. Manual Check now can retry after provider limits permit.
- A followed repository's initial baseline is distinct from an empty repository
  that later gains its first skill. The latter produces a new-skill event.
- Archived or inaccessible repositories keep their last known contents and status.
  GitHub redirects may update the canonical URL when repository identity matches.
- A malformed skill does not suppress valid siblings in the same repository.
- No skill preview may run directly from an uninspected upstream plugin directory.
  Generate a private package containing only the selected skill and its references.
- Treat skill-level hooks, executable prompt preprocessing, external references,
  or requests for unavailable tools as preview capability limits. Do not silently
  rewrite a skill into a different workflow and call the result equivalent.
- A model-rate limit or expired sign-in ends the run with a recoverable error.
  Retrying requires another explicit user action.
- Login startup points to `~/Applications/Skill Manager.app` and starts background
  mode without KeepAlive. An unknown preexisting startup entry is a conflict.
- Removing an installation does not implicitly forget its repository or delete
  preview history. Notification following remains a separate preference.
- Project instructions copy a pinned source snapshot into
  `.agent-skill-sources/<repository-id>/<commit>/` inside the chosen project, then
  link the selected project's skill directory to the skill within that project
  copy. These links never point to the app's active library. This preserves
  source-relative references and keeps project updates manual. Do not generate
  portable-copy instructions for an unresolved imported revision.
- Agent sessions may retain already-loaded instructions. Report the installed
  version accurately and explain when a fresh agent session is needed.

## Acceptance criteria

- **AC01:** A fresh user can inspect detected global skills, adopt a selected
  standalone skill, and see its verified origin and destinations. Unselected and
  externally managed installations remain unchanged.
- **AC02:** Searching or pasting a repository URL produces verified skill listings,
  including meaningful empty, malformed, unavailable, and rate-limited states.
- **AC03:** Installing one skill for both agents creates owned links to the same
  active version. Removing one agent leaves the other functional.
- **AC04:** An upstream change becomes available at all managed destinations after
  the next successful weekly/manual check. A failed update preserves the old version.
- **AC05:** Local edits and replaced links stop automatic replacement and identify
  the affected paths. A crash during adoption/update recovers without losing originals.
- **AC06:** Rollback restores the selected prior version for all managed destinations
  and pauses that skill's automatic updates.
- **AC07:** Newly added skills produce one deduplicated activity event per change;
  the notification opens the appropriate preview or grouped Activity list.
- **AC08:** Both Codex and Claude Code can each produce a real baseline/treatment
  pair using existing sign-in. Tests prove native target inclusion/exclusion and
  absence of unrelated customizations. A capability failure blocks v1 release.
- **AC09:** Opening a skill or notification makes zero model calls. Explicit runs
  support cancellation, deadlines, auth/rate-limit errors, and partial-result display.
- **AC10:** Exact cached results are reusable; changed skill/reference content,
  prompt, model, agent version, or execution profile does not reuse the old result.
- **AC11:** Project instructions are agent-specific, copyable, and cause no project
  mutations. Installation is possible without a preview.
- **AC12:** The packaged personal app supports keyboard access, readable output,
  restart persistence, closing to the menu bar, optional login startup, and
  notification navigation. Quitting stops checks until restart.

## Observability and privacy

Record local operation IDs, durations, state transitions, source commit IDs,
failure codes, and startup registration status. Cap diagnostic logs at five
files of 5 MiB each. Do not log credential values, prompt bodies, skill contents,
or full model responses. User-visible saved previews are separate private data.

No app telemetry or public preview publishing in v1. GitHub receives repository
queries/download requests. The chosen model provider receives the sample prompt
and selected skill/reference content needed for the requested run. Explain this
when the user first requests a preview. Do not request unrelated filesystem data.

## Rollout or migration

Start with temporary-home fixtures and fake agents. Prove both real preview
adapters with a small app-owned test skill before completing the UI. Use an
explicit manual pilot to adopt one selected real skill, update it, and restore
it. Broad adoption remains a choice in onboarding.

Package for personal installation after automated checks and real-agent evidence
pass. Public signing, notarization, distribution, and app auto-updates are separate
release work.

## Assumptions and defaults

- "Skill Manager" is the working product name.
- Electron, React, TypeScript, and SQLite implement the approved desktop design.
- Use npm, Electron Forge with Vite, better-sqlite3, Vitest, and Playwright for
  the planned implementation. Pin versions in the first implementation lockfile
  after checking compatibility; no dependencies are installed by this kickoff.
- Source revision identity conservatively includes the full repository snapshot.
- Adoption preserves unmatched existing contents as an imported, paused revision.
- Keep all installed history, preview history, and original backups in v1.
- The fixed seven-day interval, retry schedule, five-minute preview
  bounds, single comparison queue, and diagnostic-log bounds are implementation
  defaults. They do not add a paid background model task.

## Open questions

No unresolved product-scope questions remain after the interview and design review.

Engineering verification is still required. The observed local tools were
Codex CLI 0.148.0 and Claude Code 2.1.270. Their availability was checked, but no
model preview, authentication probe, installation change, or login-startup
experiment was run during planning. Tasks T03, T04, and T11 must prove the required
behavior. If native skill isolation or existing-sign-in support cannot meet this
PRD, report the concrete blocker and revise the design with the user. Do not
silently substitute API keys, simulated output, or single-agent previews.
