# Skill Manager PR stack review

Updated: 2026-09-25.

Use the [one-time recon map](recon-map.md) and refresh only changed entries. This ledger is a resume checkpoint, not approval to merge any PR. After all six batches, review the integrated stack and complete the remaining manual acceptance checks before merging.

## Review rules (changed 2026-09-25)

The user replaced the convergence rules for batch 1 and every later batch:

1. A round is clean when no finding is confirmed. Refuted findings do not reset the count.
2. A batch is done after one clean round that follows its last fix. If the first round confirms nothing, the batch is done after that round. Hard cap: 3 rounds per batch. At the cap, report unresolved confirmed findings and stop.
3. Finders report only defects a normal caller can reach that cause wrong behavior, data loss, a security boundary break, or a violation of an explicit PRD requirement. They do not raise raw-API-only states, fail-closed rejections of unreachable input, style or consistency issues, doc wording, or coverage gaps. The refuted batch 1 findings (B1-10 to B1-17, B1-R01, B1-R02) are precedent.
4. Refuters default to refuted when they cannot reproduce the defect.

The user also asked to continue through all batches in one run instead of one batch per invocation. Merging still requires the final integrated review and the user's hands-on checks.

| Batch | PRs | Focus | Status | Detailed record |
| --- | --- | --- | --- | --- |
| 1 | #1 | Storage, migrations, contracts | Closed under the 2026-09-25 rules: no confirmed finding after the round 7 fixes; rounds 8-12 refuted all candidates | [Batch 1](batch-1.md) |
| 2 | #2–3 | Preview isolation, authentication, cancellation, cache correctness | Closed after round 1; nothing confirmed | [Batch 2](batch-2.md) |
| 3 | #4 | GitHub intake, archive safety, snapshot integrity | Closed after round 2; B3-01 and B3-02 fixed | [Batch 3](batch-3.md) |
| 4 | #5–6 | Installation ownership, interruption recovery, updates, rollback | Closed after round 3 (cap); B4-01 to B4-04 fixed | [Batch 4](batch-4.md) |
| 5 | #7–8 | Activity, notifications, startup, desktop lifecycle, IPC, setup | Paused in round 1; five unverified candidates | [Batch 5](batch-5.md) |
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
| B1-06 | #5 | Journal operation stores an absolute, unchecked installation backup path | Confirmed; PR #1 registry guard in `fe880fc`, #5 producer compatibility in `2ce62c9` |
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
| B1-17 | #1/#10 | #10 still has pre-fix `openDatabase` | Refuted as duplicate of B1-08; #10 propagation merged |
| B2-R01 | #3 | Codex probe/arm leave empty temp directories when connect fails | Refuted; no behavioral effect |
| B2-R02 | #3 | Claude case setup failure leaves temp plugin directory | Refuted; no caller can make setup throw |
| B2-R03 | #2 | Quit during preview leaves record at `running` | Refuted; nothing reads the row |
| B2-R04 | #3 | Claude arms inherit real HOME and personal instructions | Refuted by canary experiment; evaluator uses a sealed home |
| B3-01 | #4 | GitHub transport buffered undeclared-length archives before the size check | Confirmed; fixed in `0f95762` |
| B3-02 | #4 (parser copy from #2) | SKILL.md with a BOM or padded fences indexed as malformed | Confirmed; fixed in `9c06012` |
| B4-01 | #5 | Adoption removed a selected entry when its own agent was not requested | Confirmed; fixed in `d2ea413` |
| B4-02 | #6 | Overlapping update check skipped requested sources | Confirmed; fixed in `944c93a` |
| B4-03 | #5/#6 | Local edit with unchanged commit failed checks and never paused the skill | Confirmed; fixed in `cc9b3d8`, Activity event in `ac89e59` (#7) |
| B4-04 | #6 | Unhashable local edit aborted the whole update batch | Confirmed (regression from B4-03 fix); fixed in `ce6d392` |
| B4-R01 | #6 | `resume` bypasses the operation lock | Refuted; synchronous |
| B4-R02 | #5 | Adoption renames a non-canonical skill directory | Refuted; pre-existing, backup kept |
| B4-R03 | #6 | Unreadable snapshot reported as local edit | Refuted; fail-closed, reversible |

## Resume point

Batch 1 is closed under the 2026-09-25 rules. Its last fix, `8c487ee`, was followed by rounds 8-12, which confirmed nothing. B1-05 remains an accepted residual risk. Batch 2 (#2–3) closed after round 1 with nothing confirmed. Batch 3 (#4) closed after round 2 with B3-01 and B3-02 fixed and propagated through #10. Batch 4 (#5–6) closed after round 3 with B4-01 to B4-04 fixed and propagated through #10. Batch 5 (#7–8) is paused in round 1 by the user; see its record for the resume steps.
