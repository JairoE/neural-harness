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

## Second invocation: rounds 7-12

Date: 2026-09-24. PR #1 was open against `main` at `9af2708` on GitHub; the local #1 branch held an unrecorded, unpushed commit `6e3f9e6` from the interrupted prior session. The review re-verified it rather than trusting it. Reviewed #1 heads: `6e3f9e6` (round 7), then `8c487ee` (rounds 8-12). Base `main` was unchanged. Round numbering continues from the first invocation; the six-round cap applies per invocation.

Model routing: Opus 5.5 main loop; finders pinned to Sonnet (medium effort in the Workflow); refuters on the session model at high effort. Workflow was available for rounds 10-12: run ID `wf_5f4bc340-e8e`.

### Confirmed findings and fixes

| ID | Origin | Reproduction and impact | Fix |
| --- | --- | --- | --- |
| B1-08 | #1 `src/core/storage/database.ts` | With a conflicting preexisting `sources` table at `user_version` 0, a failed initial migration left `registry.sqlite` at mode 0600, persistently in WAL mode, and with an open native handle. The regression failed on `9af2708` (mode 384 instead of 420); a fresh refuter reproduced mode, WAL header bytes, and 4 leaked descriptors, then saw all cleared on `6e3f9e6`. | `6e3f9e6` checks version, chmods, migrates, and enables WAL only after success; on failure it closes and restores the original mode. |
| B1-09 | #1 `src/core/storage/registry.ts` | `saveRevision` accepted `snapshotPath` `.`, `./`, `./.`, aliasing the whole snapshot store; installation and journal backups rejected only literal `.`, so `./` aliased the backup root. Confirmed-latent: current producers build `sourceId/commit` or `imported/<uuid>` paths, but the PRD requires validated relative snapshot and backup paths in SQLite. The regression failed before the fix. | `8c487ee` adds `Registry.ownedEntry`, rejecting any stored path that resolves to its owned root. On #5 the stricter `containedEntryPath` backup guards were kept during the merge. |

### Accepted, refuted, and latent candidates

- B1-05 (accepted residual risk): the app data root is created `0700`; exploiting the lstat-to-open swap needs code running as the same user, which can already write `registry.sqlite` and every managed directory directly. The pinned `better-sqlite3` does not expose `SQLITE_OPEN_NOFOLLOW`. No further change in PR #1.
- B1-10 refuted: `Result<T>`'s error branch is the `AppError` shape, not the class; the plan specifies code/message/retry fields, and IPC structured clone drops class prototypes. Nothing produces `Result<T>` yet.
- B1-11 refuted: cleanup `chmod` or `close` masking the original error. `close()` cannot throw there; the restore chmod fails only under the accepted B1-05 threat; no caller branches on the message.
- B1-12 refuted: `listOperations` read path lacks the root-alias guard. No writer in any build produces such a row, and #5 onward reads through `containedEntryPath`.
- B1-13 latent, not fixed: lexical `relative()` of an absolute backup against a non-canonical backups root rejects a valid path. It fails closed; the only producer joins from `roots.backups`, and the journal bounds check refuses such paths first.
- B1-14 refuted: `docs/progress.md` "13 tests pass" is the accurate T01 checkpoint at `e0f6f6a`.
- B1-15 refuted: `saveSkill` stores `Skill.path` unvalidated. The only producer walks a local snapshot, every filesystem consumer uses `containedPath`, and the PRD's validated-path rule covers app-storage paths, not repository-relative skill paths.
- B1-16 refuted: registry and database validation throw plain `Error` rather than `AppError`. No boundary produces `Result<T>` or reads `.code`; service catchers map non-`AppError` to `io_error` or default retry.
- B1-17 refuted as a duplicate of B1-08: #10 (`47baf77`) still has pre-fix `openDatabase` because the #10 propagation merge is pending (see below), not because merge `8c0f554` dropped a fix; `8c0f554` predates `6e3f9e6`.

### Rounds

- Round 7 (#1 at `6e3f9e6`): security raised B1-09, correctness raised B1-11, spec raised B1-10; B1-08 (unrecorded prior-session fix) was independently refuted-or-reproduced and confirmed. B1-09 confirmed-latent and fixed in `8c487ee`.
- Round 8 (`8c487ee` plus propagation merges `2849925`, `7a44ba4`, `9ecbe72`): security raised B1-12, correctness raised B1-13, spec found nothing new.
- Round 9: security raised B1-15, spec raised B1-14, correctness found nothing new. Both refuted.
- Round 10 (Workflow): all three finders found nothing new. First dry round.
- Round 11 (Workflow): B1-16 raised and refuted. Dry count reset.
- Round 12 (Workflow): B1-17 raised and refuted. Six-round cap reached with only one dry round since the last fresh candidate.

Convergence status: **incomplete**. The loop's rule counts any fresh candidate as non-dry even when refuted. No confirmed finding arose after round 7; rounds 9-12 produced only refuted candidates.

Subagent IDs: round 7 finders `a22ccb2b4a64baff7` (security), `a5c56cda54e83f8eb` (correctness), `a51b3a030e8a294da` (spec); refuters `acb45b0cd8da079eb` (B1-08), `a77f8ba58099e7c69` (B1-09), `a32618520093b536f` (B1-10), `a4ef357c10c89c1c0` (B1-11). Round 8 finders `afa0957f6d7cd4cce`, `a271afe184755f72a`, `a8be03395a435b6c4`; refuters `a47f268e2e92988a2` (B1-12), `a8350824b6f02c991` (B1-13). Round 9 finders `ad0e470786a447ec8`, `ab8a6ed96922fbbe4`, `ab5a2688fcdcfa5a6`; refuters `a63552f1ca53a5cd9` (B1-14), `a12cb66084fbd7a91` (B1-15). Workflow `wf_5f4bc340-e8e`: round 10 finders `ac6d1db3e4bef92d7`, `aaddf0c490cc5262a`, `a9839babe7908e997`; round 11 finders `a3239c78536a061f1`, `a600841fc2ec3772c`, `a850fa19ae4b91b91`, refuter `af523f341d4641538` (B1-16); round 12 finders `a4574ff93b4cf5154`, `a5b130c26118228de`, `a2acdc869829faa7e`, refuter `a2720183eabdbb5be` (B1-17).

### Commands and outcomes

- `npx vitest run tests/storage.test.ts tests/contracts.test.ts` at `6e3f9e6`: 21 passed. The B1-08 regression against `9af2708`'s `database.ts`: failed (mode 384 vs 420), as expected.
- B1-09 regression before the fix: failed ("expected [Function] to throw"). After `8c487ee`: focused storage and contract tests 22/22; `npm run typecheck`, targeted ESLint, and `git diff --check` passed.
- Propagation: #2 `2fccd3d`, #3 `2243766`, #4 `79c00e4` (via `2849925`, conflict resolved by placing migrations 001 and 002 inside the new try/catch with WAL after both), #5 `7a44ba4` (conflict resolved keeping `containedEntryPath` backup guards; storage, contracts, installation, and recovery tests 39/39), #6 `0bcbf51`, #7 `a0dadea`, #8 `3d81adb` (via `9ecbe72`, conflict resolved keeping raw SQL imports), #9 `0ffb82a`.
- Batch-level check on #9 `0ffb82a`: `tsc --noEmit` passed; `vitest run` 121/121 across 19 files. No live adapter check: adapters did not change.
- Push: `git push` of #1-#9 succeeded as fast-forwards. No PR was merged.
- Blocked: merging `codex/discovery-previews` into `codex/personal-release` (#10) in the main checkout was denied by the automated permission classifier. #10 therefore lacks `6e3f9e6` and `8c487ee` and its merged descendants. The user must perform or authorize that merge, keeping the `openDatabase` try/catch with WAL after migrations 001-002 and the #8 raw SQL imports, then run `npm test` and `npm run typecheck` on #10 and push.

Exact next batch: after the #10 propagation merge, resume batch 1, PR #1, for a third invocation seeking two consecutive dry finder rounds at `8c487ee` (or the user explicitly accepts the current convergence status). Batch 2, PRs #2–3, follows only after batch 1 closes.
