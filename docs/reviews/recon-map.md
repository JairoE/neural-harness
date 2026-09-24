# Skill Manager PR stack recon map

Recorded: 2026-09-24. Reuse this map for later invocations; refresh only entries affected by new commits or changed PR bases. Recon subagents: `/root/recon_dependencies`, `/root/recon_drift`, `/root/recon_environment`. Workflow was unavailable, so there is no run ID.

All ten PRs were open when checked through GitHub CLI. Their local heads matched the GitHub heads, and the working tree was clean. Each PR's actual base is the preceding row's head branch, except #1, which targets `main`. Local history is linear at these heads; later forward merges will change their commit IDs.

| PR | Head branch | Base branch | Reviewed initial head | Main dependency |
| --- | --- | --- | --- | --- |
| #1 | `codex/storage-foundation` | `main` | `e0f6f6ad085636c5be3ba4384c5de8131dd9d588` | T01 storage, contracts, roots |
| #2 | `codex/preview-coordinator` | `codex/storage-foundation` | `0fe8a2bdc7b651a6e189cfce9f48c0b04725f47b` | Preview state and cache use registry and revision IDs |
| #3 | `codex/agent-previews` | `codex/preview-coordinator` | `71afa141ec3b12b45f8a047f94c898ad813f4878` | Agent adapters consume preview contracts |
| #4 | `codex/github-catalog` | `codex/agent-previews` | `4bba78b835a9c31cb3ccd1d88fb1269515283889` | Adds migration 002 and source/catalog records |
| #5 | `codex/installation-ownership` | `codex/github-catalog` | `f17a4f79b59993a2ad1871a33da5d8c7e9aacdf1` | Ownership and journal use roots, backup paths, registry |
| #6 | `codex/weekly-updates` | `codex/installation-ownership` | `30b1c924de29068da2cca29ed07cd7c7ffa68af0` | Updates use revision and installation records |
| #7 | `codex/activity-platform` | `codex/weekly-updates` | `1c8324e81f69d5735ce42cfa4f60a1d2ebcf09e1` | Activity and startup use registry and app roots |
| #8 | `codex/desktop-dashboard` | `codex/activity-platform` | `fc83b27f6694911f48c238085f8e6057187dbc41` | Desktop composition opens database and roots |
| #9 | `codex/discovery-previews` | `codex/desktop-dashboard` | `9b44bacf0bf2ced2f7d49e5d9386b98ba62cfa55` | UI consumes preview, catalog, installation services |
| #10 | `codex/personal-release` | `codex/discovery-previews` | `f8ca319f0716c120b455f58eff5ba8d081aed76b` | Packaged app resolves migrations and agent executables |

Batch 1 propagation refresh: #1 reached `9af2708`, #5 added backup-record compatibility at `2ce62c9`, and the final code tree reached #10 at `df2904e` before review documentation. #4's merge retained migration 002 and moved the newer-version guard ahead of writes; #8's merge retained packaged raw SQL imports. PR base branch names did not change. Recheck remote states and head IDs before the next review invocation.

Second batch 1 refresh: #1 reached `8c487ee` (`6e3f9e6` failed-migration cleanup, `8c487ee` root-alias guard). Pushed heads: #2 `2fccd3d`, #3 `2243766`, #4 `79c00e4`, #5 `7a44ba4`, #6 `0bcbf51`, #7 `a0dadea`, #8 `3d81adb`, #9 `0ffb82a`. #4 and #8 merges keep migrations 001-002 inside the new try/catch with WAL enabled last; #5 keeps its `containedEntryPath` backup guards. #10 is not yet refreshed and remains at its prior head plus review documentation.

## Load-bearing code and requirements

- T01's named files and tests are in `docs/features/skill-manager-v1/implementation-plan.md` under T01. The PRD's persistent record table and path/storage rules are under "Data and API contract" in `docs/features/skill-manager-v1/PRD.md`.
- `src/core/storage/database.ts` applies SQLite migrations. `src/core/storage/registry.ts` owns typed record writes. `src/core/filesystem/roots.ts` establishes app directories; `paths.ts` checks relative paths and symlinks. `src/shared/contracts.ts` and `validation.ts` define record and request boundaries.
- `tests/helpers/temp-home.ts` creates disposable homes. Node 24.11.0 and npm 11.6.1 were available; the initial focused T01 check passed 13 tests and typecheck passed. Default tests exclude live/e2e work.
- Later phases add one SQL migration, `002_repository_search_cache.sql`, in #4. This is expected evolution, not T01 drift. Batch 1 must be reviewed at its actual head, where schema version is 1.

## Verification gaps to revisit

- The later v1-to-v2 upgrade lacks a populated v1 fixture test. Attribute any defect to #4 after inspecting its migration; do not expand batch 1 into that code.
- T01 storage tests initially omit direct round trips for operations, previews, activity, and settings. Later service tests exercise some of these records. Reviewers should judge concrete behavior before treating coverage alone as a defect.
- The personal-release manual login, notification, menu-bar, and selected real-skill pilot checks remain pending in `docs/verification/personal-release.md`. A completed PR review batch does not close them.
