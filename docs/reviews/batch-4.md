# Batch 4 review: PRs #5–6 installation ownership, interruption recovery, updates, and rollback

Date: 2026-09-25. Rules: the 2026-09-25 review rules in [the stack ledger](pr-stack-review.md). The batch used all three allowed rounds and closed on round 3.

| PR | Head branch | Actual base | Reviewed heads | Scope |
| --- | --- | --- | --- | --- |
| #5 | `codex/installation-ownership` | `codex/github-catalog` (`0f95762`) | `cc7a2a8` (round 1), fix `d2ea413` | T06 detection, provenance, adoption, mutation journal, recovery |
| #6 | `codex/weekly-updates` | `codex/installation-ownership` | `2fb8e4d` (round 1), fixes `944c93a`, `cc9b3d8`, `ce6d392` | T07 scheduling, update checks, operation lock, local edits, rollback |

Neither PR changes `package.json`. Model routing: Opus 5.5 main loop; finders on Sonnet at medium effort; refuters on the session model at high effort. All experiments used disposable homes and fake providers; no real skill installation, plugin cache, or login was touched.

## Axis coverage

- Ownership: selected-only adoption, ownership fingerprints before mutation, destinations confined to agent skill directories, plugin caches and other managers, backups.
- Recovery: journal steps under interruption, idempotent recovery, restoring originals, partial two-agent operations.
- Updates: seven-day scheduling and retries, the shared operation lock, local-edit and conflict pauses, shared pointer switching, rollback and resume.
- Spec fidelity: R01–R05 and R10–R16, the Installation and Operation records, and T06/T07 acceptance.

## Confirmed findings and fixes

| ID | Origin | Reproduction and impact | Fix |
| --- | --- | --- | --- |
| B4-01 | #5 `src/core/installations/service.ts` `adoptUnlocked` | Setup lets the user tick a standalone entry and untick its own agent. Adopting a `~/.agents/skills`, `~/.claude/skills`, or legacy `~/.codex/skills` entry for only the other agent moved the original into backups, wrote nothing in its place, and recorded no installation pointing at the backup. The skill vanished from its own agent. Reproduced for all three locations. | `d2ea413` always plans a destination for each selected entry's own agent, so the entry becomes a managed link with its backup recorded. Regression covers both agents. |
| B4-02 | #6 `src/core/updates/service.ts` `check` | Pressing Check for updates while a startup or wake check of only due sources was running joined that job; sources that were not due were never checked, yet the call returned normally. | `944c93a` joins a running job only when it covers every requested source; otherwise it waits and then checks the sources the job did not cover. |
| B4-03 | #5 pointer design, surfaced by #6 update checks | Installed destinations resolve into the active revision's snapshot, as the PRD intends, so an ordinary edit changes the snapshot. With an unchanged upstream commit, every source check then failed with "Stored snapshot changed unexpectedly" and backed off, and the edited skill was never paused (R14). | `cc9b3d8` detects edited snapshots before each source check, pauses the affected skills with "Local edits in" and their destinations, and records an unchanged-commit local-edit conflict as a successful check. On #7, `ac89e59` also publishes a `skill-conflict` Activity event for each newly paused skill. |
| B4-04 | #6, introduced by the B4-03 fix | A dangling link (for example an editor lock file) inside an installed skill made local-edit detection throw before the per-source error handling. The whole batch aborted: later sources were skipped, collected Activity was lost, and the source got no retry backoff. | `ce6d392` treats a snapshot that cannot be fingerprinted as locally edited, so only that skill pauses and the batch continues. |

Pausing every skill that shares an edited revision, and refusing sibling installs from it, are intended conservative behavior under the PRD rule to hash the complete retained snapshot.

## Refuted candidates

- B4-R01 (#6): the `resume` IPC handler bypasses the operation lock. Refuted: `resume` is synchronous with no await, and the IPC code is not in this batch.
- B4-R02 (#5): planning the own agent relocates a directory whose name differs from the skill name. Refuted: adoption has always used the registered skill name, the original is kept as a recorded backup, and no PRD rule preserves non-canonical directory names.
- B4-R03 (#6): an unreadable snapshot file is reported as a local edit. Refuted: the only reproduction is changing permissions on app storage (accepted same-user risk), the result is a reversible pause, and failing closed is deliberate.

## Rounds

- Round 1 (Workflow `wf_56cfffbc-296`, reviewing `2fb8e4d`): finders `a24372a0ab99eccd1`, `ab0a7cc36b9a90d61`, `aa10449ee8316b8be`, `a078851ee3f90abef`; refuters `a26ffd3d55218325a` (B4-01 confirmed), `ac4ec3a04948da733` (B4-02 confirmed), `a35c4bdf333ef13c4` (B4-03 confirmed), `af3a62b1fc5e7ec7b` (B4-R01 refuted).
- Round 2 (Workflow `wf_5aa0c70e-0c9`, reviewing the fixes through `ac89e59`): finders `ac32fb139b63428d3`, `a90f7682a4390f68a`; refuters `a87dddc79b451c4ca` (B4-04 confirmed), `a94227b2c65ab016e` (B4-R02 refuted).
- Round 3 (Workflow `wf_329d293c-4e6`, reviewing `cc9b3d8..ce6d392`): finder `a6fb12dc5ca2d2227`; refuter `a0b89fd0b38f56c64` (B4-R03 refuted). Nothing confirmed; batch 4 closed at the cap.

## Verification

- Each regression failed before its fix: B4-01 `ENOENT` on the original path; B4-02 provider calls `['101']`; B4-03 skill not paused; B4-04 `AppError: Dangling link` escaping `check()`. #7's Activity assertion failed before `ac89e59`.
- #6 after B4-01 to B4-03: `vitest run` passed 110 tests across 11 files; typecheck and targeted ESLint passed.
- Propagation: the #7 merge `29c9f57` conflicted in `src/core/updates/service.ts`; it keeps #7's Activity-returning source checks and the new local-edit path. Heads after B4-04: #5 `d2ea413`, #6 `ce6d392`, #7 `00978ad`, #8 `a1a5cc2`, #9 `19118eb`, #10 `fd5a826`.
- #10: `npm run typecheck` passed; `npm test` passed 130 tests across 20 files. No live adapter check: adapter code did not change. The Electron fixture journey is left for batch 5–6 verification, where the desktop code is reviewed.

Next batch: 5, PRs #7–8.
