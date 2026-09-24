# Skill Manager PR stack review

Updated: 2026-09-24.

Review one fixed batch per invocation. Use the [one-time recon map](recon-map.md) and refresh only changed entries. This ledger is a resume checkpoint, not approval to merge any PR. After all six batches, review the integrated stack and complete the remaining manual acceptance checks before merging.

| Batch | PRs | Focus | Status | Detailed record |
| --- | --- | --- | --- | --- |
| 1 | #1 | Storage, migrations, contracts | Two invocations (12 rounds) hit the cap; incomplete convergence; #10 propagation pending; resume here | [Batch 1](batch-1.md) |
| 2 | #2–3 | Preview isolation, authentication, cancellation, cache correctness | Pending after batch 1 | Pending |
| 3 | #4 | GitHub intake, archive safety, snapshot integrity | Pending | Pending |
| 4 | #5–6 | Installation ownership, interruption recovery, updates, rollback | Pending | Pending |
| 5 | #7–8 | Activity, notifications, startup, desktop lifecycle, IPC, setup | Pending | Pending |
| 6 | #9–10 | Discovery and preview UI, service integration, executable resolution, packaging | Pending | Pending |

## Seen findings across batches

Every later finder must deduplicate against confirmed and refuted entries here and in the detailed batch records.

| ID | Origin | Finding | Verdict / status |
| --- | --- | --- | --- |
| B1-01 | #1 | App data and managed child roots follow preexisting symlinks | Confirmed; fixed in `3614d9d` |
| B1-02 | #1 | `registry.sqlite` follows a preexisting symlink | Confirmed; fixed in `3614d9d` |
| B1-03 | #1 | Installation backup path stored without relative-path validation | Confirmed; registry fixed in `3614d9d`; dependent #5 caller requires propagation fix |
| B1-04 | #1 | Existing database hard link passes the file guard | Confirmed; fixed in `6eab7a3` |
| B1-R01 | #1 | Updating a skill's source can leave an old-source active revision | Refuted as an application defect; catalog keys include source ID, so no normal caller reaches it |
| B1-R02 | #1 | `saveSkillState` accepts `valid: false` revisions | Refuted as an application defect; active-pointer service callers validate the candidate first |
| B1-05 | #1 | Same-user concurrent file swap between database check and SQLite open | Confirmed narrow race; accepted residual risk (same-user attacker already has write access; no NOFOLLOW in binding) |
| B1-06 | #5 | Journal operation stores an absolute, unchecked installation backup path | Found while tracing batch 1 storage consumers; PR #1 registry guard in `fe880fc`, #5 producer compatibility pending |
| B1-07 | #1 | Newer-version database changes mode and journal before refusal | Confirmed by failing regression; fixed in `9af2708` |
| B1-08 | #1 | Failed initial migration leaves mode 0600, WAL, and an open handle | Confirmed; fixed in `6e3f9e6` |
| B1-09 | #1 | Stored snapshot/backup paths `.`/`./` alias the owned root | Confirmed-latent; fixed in `8c487ee` |
| B1-10 | #1 | `Result<T>` error branch is not the `AppError` class | Refuted; plan specifies the shape, IPC drops prototypes |
| B1-11 | #1 | Cleanup `chmod`/`close` failure masks the original open error | Refuted; unrealistic, no behavioral effect |
| B1-12 | #1 | `listOperations` read path lacks the root-alias guard | Refuted; no writer produces it, later branches guard reads |
| B1-13 | #1 | Lexical `relative()` of absolute backup vs non-canonical root rejects a valid path | Latent, fails closed, unreachable; not fixed |
| B1-14 | #1 | `progress.md` T01 "13 tests pass" | Refuted; accurate historical checkpoint |
| B1-15 | #1 | `saveSkill` stores `Skill.path` unvalidated | Refuted; local-walk producer, `containedPath` consumers, no PRD rule |
| B1-16 | #1 | Registry/database validation throws plain `Error`, not `AppError` | Refuted; no boundary reads `.code` |
| B1-17 | #1/#10 | #10 still has pre-fix `openDatabase` | Refuted as duplicate of B1-08; #10 propagation merge pending |

## Resume point

Batch 1 is not closed. The second invocation (rounds 7-12, Workflow `wf_5f4bc340-e8e`) fixed B1-08 and B1-09, dispositioned B1-05, and refuted every later candidate, but reached the six-round cap with only one dry round. #1-#9 are pushed with the fixes. #10 (`codex/personal-release`) still needs `codex/discovery-previews` merged in; an automated permission check blocked that merge. Next: the user performs or authorizes the #10 merge, then resume batch 1 for two consecutive dry rounds at `8c487ee` unless the user explicitly accepts the current status. Batch 2 (#2–3) starts only after batch 1 closes.
