# Skill Manager PR stack review

Updated: 2026-09-24.

Review one fixed batch per invocation. Use the [one-time recon map](recon-map.md) and refresh only changed entries. This ledger is a resume checkpoint, not approval to merge any PR. After all six batches, review the integrated stack and complete the remaining manual acceptance checks before merging.

| Batch | PRs | Focus | Status | Detailed record |
| --- | --- | --- | --- | --- |
| 1 | #1 | Storage, migrations, contracts | Six-round cap; incomplete convergence, resume here | [Batch 1](batch-1.md) |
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
| B1-05 | #1 | Same-user concurrent file swap between database check and SQLite open | Confirmed narrow race; disposition in batch record |
| B1-06 | #5 | Journal operation stores an absolute, unchecked installation backup path | Found while tracing batch 1 storage consumers; PR #1 registry guard in `fe880fc`, #5 producer compatibility pending |
| B1-07 | #1 | Newer-version database changes mode and journal before refusal | Confirmed by failing regression; fixed in `9af2708` |

## Resume point

The next invocation resumes batch 1 (#1). Reassess unresolved B1-05, then run a fresh find→refute cycle on the propagated fixes until two consecutive finder rounds find nothing new. The six-round cap ended this invocation after only one clean round. Batch 2 (#2–3) starts only after batch 1 closes.
