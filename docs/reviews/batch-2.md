# Batch 2 review: PRs #2–3 preview isolation, authentication, cancellation, and cache correctness

Date: 2026-09-25. Rules: the user's 2026-09-25 review rules in [the stack ledger](pr-stack-review.md). A round is clean when it confirms nothing; the batch closes after one clean round following its last fix; cap 3 rounds.

| PR | Head branch | Actual base | Reviewed head | Scope |
| --- | --- | --- | --- | --- |
| #2 | `codex/preview-coordinator` | `codex/storage-foundation` (`8c487ee`) | `2fccd3d` | T02 preview coordinator, inspected package, cache |
| #3 | `codex/agent-previews` | `codex/preview-coordinator` (`2fccd3d`) | `2243766` | T03 Codex adapter, T04 Claude adapter and live gate |

The review used each PR's incremental diff and the batch's combined tree at `2243766`. Merge commits that only carried batch 1 fixes forward were out of scope. `package-lock.json` bulk was excluded; `package.json` changes were checked.

Model routing: Opus 5.5 main loop; finders on Sonnet at medium effort (user routing rules); refuters on the session model at high effort. Fake agents and disposable homes only; no live model calls unless an adapter fix invalidates existing live evidence.
