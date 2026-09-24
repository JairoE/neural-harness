# Batch 1 review: PR #1 storage, migrations, and contracts

Date: 2026-09-24. PR [#1](https://github.com/JairoE/neural-harness/pull/1) was open against `main` at `e0f6f6ad085636c5be3ba4384c5de8131dd9d588` when review began. Base `main` was `ed68255d1791954a57a9f6de5994ac2d1bde6238`; the reviewed #1 code head after fixes was `9af2708307feed3b81f35aadce6fc04b5d9914cf`. The original working tree was clean. Its incremental diff adds planning documents plus T01, including the one SQL migration, registry, request contracts, root/path helpers, and focused tests. Generated files and lockfile bulk were excluded from line-by-line inspection; `package.json` dependency changes were checked.

The review used the batch's final tree at #1 and traced later callers only to assess findings. The initial heads, actual PR bases, dependency map, and known verification gaps are in [recon-map.md](recon-map.md). No earlier `docs/reviews/` records existed. Workflow was unavailable; subagent IDs are recorded below instead of a workflow run ID.

## Axis coverage

- Security and hard constraints: checked app-owned roots, path containment, database file handling, validation of repository URLs and preview requests, and the PRD rule against writing outside owned storage.
- Correctness: checked migration/reopen behavior, foreign keys, registry upserts and transactions, linked-path boundaries, and focused storage tests.
- Spec fidelity: compared the T01 implementation with the product PRD, v1 persistent-record table, internal contract, and T01 plan. Traced #5 backup production and later revision-pointer callers only to classify PR #1 findings.

## Confirmed findings and fixes

| ID | Origin | Reproduction and impact | Fix |
| --- | --- | --- | --- |
| B1-01 | #1 `src/core/filesystem/roots.ts` | A symlinked app data root made `ensureRoots` create snapshots, backups, previews, and logs under a disposable foreign directory. A linked `logs` child was accepted for later writes. | `3614d9d` walks each directory component and rejects linked or non-directory roots before writing through them; regression tests use disposable homes. |
| B1-02 | #1 `src/core/storage/database.ts` | A symlinked `registry.sqlite` made `Registry` migrate and chmod an external SQLite file. | `3614d9d` rejects linked/nonregular database and sidecar files before opening; focused regression passed after failing on the prior code. |
| B1-03 | #1 `src/core/storage/registry.ts` and `src/shared/contracts.ts` | `saveInstallation` accepted an absolute backup path outside app storage, persisted it, and returned it after reopen. The PRD requires validated relative backup paths in SQLite. | `3614d9d` permits only validated relative paths below the backup root; `2ce62c9` adapts the #5 producer. |
| B1-04 | #1 `src/core/storage/database.ts` | A hard link to an external SQLite file passed the symlink-only check; SQLite then migrated the shared inode. The regression failed before the fix. | `6eab7a3` rejects linked database/sidecar inodes (`nlink !== 1`); focused test passes. |
| B1-06 | #5 `src/core/installations/service.ts`, exposed through the #1 registry contract | Normal selected adoption persists an absolute `Operation.changes[].backup` path in SQLite. A disposable adoption and raw storage test reproduced this independently of B1-03. | `fe880fc` makes the #1 registry validate and persist relative journal backup paths while resolving them for journal callers. `2ce62c9` adapts the #5 installation record and permits a stored backup symlink without following its final target. Focused adoption and recovery checks pass; #5 has not received a full batch 4 review. |
| B1-07 | #1 `src/core/storage/database.ts` | Opening a database with a newer `user_version` changed its mode to `0600` and persistent journal mode to WAL before throwing. A disposable regression failed with those changes observed. | `9af2708` checks the schema version before chmod and WAL setup; the same test now passes. |

## Refuted or unresolved candidates

- B1-R01: Changing a skill's `sourceId` with the same key leaves an old-source active revision at the raw registry API. A temporary test reproduced the SQL state, but the production catalog constructs keys from source ID and path, so source changes create new keys. No normal application caller reaches the mismatch.
- B1-R02: A direct registry call can set an invalid revision active, but installation, update, rollback, and adoption callers validate candidates before changing the active pointer. The attempted isolated test did not run because it was outside Vitest's include path; the verdict rests on caller tracing.
- B1-05: A concurrent process with the same user account can swap `registry.sqlite` for a symlink after the path check and before the native SQLite open. A disposable Vitest filesystem mock reproduced the external migration and chmod. The pinned `better-sqlite3` binding does not expose SQLite's `SQLITE_OPEN_NOFOLLOW` flag, so a second pathname check would not close this race. This remains unresolved and must be assessed before merge. The sidecar variant was not reproduced.

## Rounds and people

- Round 1: security found B1-01/B1-02, correctness found B1-R01, spec found B1-03. Fresh refuters confirmed B1-01/B1-02/B1-03 and refuted B1-R01 as an application defect.
- Round 2: security found B1-04, confirmed by the subsequent focused regression and fresh refuter. Correctness and spec found no other new issue.
- Round 3: security found B1-R02 and B1-05. Fresh refuters rejected B1-R02 as app-unreachable and reproduced B1-05. Correctness and spec found no other new issue.
- Round 4: correctness found B1-06. A fresh refuter reproduced normal adoption on #5 and judged it a separate later-PR finding. The #1 storage boundary was hardened; the dependent caller still needs propagation verification. Security and spec found no other new issue.
- Round 5: correctness found B1-07. Security and spec found no new issue. The focused test failed before `9af2708` and passed after it.
- Round 6: security, correctness, and spec finders found no new issue after B1-07. This is one consecutive clean round, so the review did not converge before its six-round cap. Stop here and resume batch 1 in the next invocation.

Recon mapper IDs: `/root/recon_dependencies`, `/root/recon_drift`, `/root/recon_environment`. Round 1 finders: `/root/find_security_r1`, `/root/find_correctness_r1`, `/root/find_spec_r1`. Fresh round 1 refuters: `/root/refute_root_symlink`, `/root/refute_db_symlink`, `/root/refute_backup_path`, `/root/refute_source_move`. Later security finder: `/root/find_security_r2`; later correctness/spec finders reused `/root/refute_source_move` and `/root/find_spec_r1`. Hard-link refutation: `/root/refute_db_hardlink_fast` (an earlier `/root/refute_db_hardlink` attempt was interrupted without a verdict). Round 3 fresh refuters: `/root/refute_invalid_revision`, `/root/refute_db_race`. Round 4 refuter: `/root/refute_operation_backup`. Round 5 refuter: `/root/refute_newer_db_mutation`. One round 5 spec agent final message hit a usage limit after reporting no new finding; a repeat of that axis returned no new finding. Finder refutations and findings were deduplicated against every row above.

## Verification and release boundary

- Before fixes: `npm test -- tests/storage.test.ts tests/contracts.test.ts` failed on linked roots, linked database file, and backup path. The new hard-link test then failed before its fix.
- After fixes: the same focused command passed 20 tests; `npm run typecheck` and targeted ESLint on changed source/test files passed. `git diff --check` passed.
- Repository-wide `npm run lint` failed on ignored `.local/` probe scripts and generated `src/renderer/.vite/` assets left from the later stack head. Those files were preserved; this is not evidence of a PR #1 source lint failure.
- On #5 after propagation, `npm test -- tests/installations.test.ts tests/recovery.test.ts` first failed six adoption/recovery cases because the new installation validator rejected absolute backups. After `2ce62c9`, focused adoption, recovery, storage, and contract tests passed 37/37; typecheck and targeted lint passed.
- On the final stacked tree, `npm test` passed 121/121 across 20 files; `npm run typecheck` and targeted lint on changed files passed. `npm run build` compiled the app, then macOS ad hoc signing failed on Finder metadata/resource-fork attributes in the generated app under the synced Desktop workspace. This is not passing package verification. No live adapter check was rerun because adapter behavior did not change.
- Forward merges preserved published branch history. #2 `df2ba12`, #3 `94c8a65`, #4 `a87fd57` (migration version-guard conflict resolved), #5 `2ce62c9`, #6 `3d9efe1`, #7 `bc71443`, #8 `8c0f554` (packaged SQL import conflict resolved), #9 `a6cf581`, and #10 `df2904e` were local code heads before review documentation. #1 remained `9af2708`. All ten branch pushes succeeded as fast-forwards; GitHub confirmed all ten PRs open with their original base branches and updated heads. No PR was merged.
- Manual release checks still pending: unlocked setup, user logout/login startup, notification/menu-bar behavior, and one selected real standalone skill pilot. Batch 1 does not approve the product for merge.

Exact next batch: resume batch 1, PR #1. Resolve or explicitly disposition B1-05 and seek two consecutive finder rounds with no new findings on the propagated fixes. Batch 2, PRs #2–3, follows only after batch 1 closes.
