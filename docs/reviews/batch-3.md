# Batch 3 review: PR #4 GitHub intake, archive safety, and snapshot integrity

Date: 2026-09-25. Rules: the 2026-09-25 review rules in [the stack ledger](pr-stack-review.md).

| PR | Head branch | Actual base | Reviewed heads | Scope |
| --- | --- | --- | --- | --- |
| #4 | `codex/github-catalog` | `codex/agent-previews` (`2243766`) | `79c00e4` (round 1), fixes `79c00e4..0f95762` (round 2) | T05 repository discovery, commit-pinned snapshots, catalog indexing, migration 002 |

`package.json` has no dependency changes in #4. Generated files and lockfile bulk were excluded. Model routing: Opus 5.5 main loop; finders on Sonnet at medium effort; refuters on the session model at high effort.

## Axis coverage

- Security and archive safety: URL validation and redirects, unauthenticated GitHub requests, tar extraction (traversal, links, special entries, headers, size), snapshot permissions, and untrusted metadata.
- Snapshot integrity: commit pinning, atomic finalize and cleanup, snapshot reuse, fingerprints, concurrent fetches, and Revision/Skill records.
- Catalog: search pagination and retry, search cache and migration 002 on a populated v1 database, SKILL.md parsing, skill keys, removed skills, and source dedupe.
- Spec fidelity: Discovery and source tracking requirements, the discovery/snapshot/catalog contracts, and T05 acceptance.

## Confirmed findings and fixes

| ID | Origin | Reproduction and impact | Fix |
| --- | --- | --- | --- |
| B3-01 | #4 `src/core/repositories/github.ts` `fetchTransport` | Real GitHub tarball responses from `codeload.github.com` carry no `Content-Length` (checked with header-only `curl` against two public repositories), so the early size check never fires and `response.arrayBuffer()` read the whole archive before the 100 MiB check. A stubbed 400 MiB stream was read in full. A large repository could hold the Electron main process on a multi-GB download. | `0f95762` reads the body in chunks and cancels once the total exceeds the limit. The regression reads at most a few 1 MiB chunks past a 4 MiB limit; it read all 41 before the fix. |
| B3-02 | #4 `src/core/catalog/indexer.ts`; same parser in #2 `src/core/previews/package.ts` | A valid SKILL.md starting with a UTF-8 byte-order mark, or with spaces after a `---` fence, was indexed as `malformed` ("Skill metadata is missing"), and previews then refused it. Claude Code 2.1.270's own loader accepts both forms. | `9c06012` adds `src/core/catalog/frontmatter.ts`, which strips a leading BOM and allows horizontal whitespace after either fence, and uses it in the indexer and the preview package. Regressions cover both. |

## Rounds

- Round 1 (Workflow `wf_6b35ac27-973`, reviewing `79c00e4`): finders `a14fbbc15678f45ff` (security, 1 candidate), `a25274f17187c0279` (integrity, 1), `aec3e7663adddfd07` (catalog, 0), `abe0cd878f395c2a5` (spec, 0). Refuter `a707d6007d1f90e69` confirmed B3-01; refuter `ababda3cf08c9e8d7` confirmed B3-02.
- Round 2 (Workflow `wf_eea229e2-335`, reviewing only `79c00e4..0f95762` and its callers): finders `a334a43da5f345bc3` (security) and `a42e95be5573cd0c1` (correctness) returned no findings. Batch 3 closed.

## Verification

- Each regression failed before its fix and passed after it (B3-01: 41 chunks read; B3-02: `malformed` status and "Skill metadata is missing").
- #4 at `0f95762`: `tsc --noEmit` passed; `vitest run` passed 78 tests across 8 files. Targeted ESLint and Prettier passed.
- Propagation without conflicts: #5 `cc7a2a8`, #6 `2fb8e4d` (auto-merged `github.ts`; the streaming read is intact on #9), #7 `d2bc2db`, #8 `d9286f2`, #9 `d2df7a6`, #10 `58c4dc4`. No other strict frontmatter parser or unbounded `arrayBuffer()` read exists in the stack.
- #10 after propagation: `npm run typecheck` passed; `npm test` passed 126 tests across 20 files. No live adapter check: adapter code did not change.

Next batch: 4, PRs #5–6.
