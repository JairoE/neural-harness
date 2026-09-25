# Batch 2 review: PRs #2–3 preview isolation, authentication, cancellation, and cache correctness

Date: 2026-09-25. Rules: the user's 2026-09-25 review rules in [the stack ledger](pr-stack-review.md). A round is clean when it confirms nothing; the batch closes after one clean round following its last fix; cap 3 rounds.

| PR | Head branch | Actual base | Reviewed head | Scope |
| --- | --- | --- | --- | --- |
| #2 | `codex/preview-coordinator` | `codex/storage-foundation` (`8c487ee`) | `2fccd3d` | T02 preview coordinator, inspected package, cache |
| #3 | `codex/agent-previews` | `codex/preview-coordinator` (`2fccd3d`) | `2243766` | T03 Codex adapter, T04 Claude adapter and live gate |

The review used each PR's incremental diff and the batch's combined tree at `2243766`. Merge commits that only carried batch 1 fixes forward were out of scope. `package-lock.json` bulk was excluded; `package.json` changes were checked.

Model routing: Opus 5.5 main loop; finders on Sonnet at medium effort (user routing rules); refuters on the session model at high effort. Fake agents and disposable homes only; no live model calls unless an adapter fix invalidates existing live evidence.

## Axis coverage

- Security and hard constraints: preview isolation (text/code and bundled references only), inspected package boundary, process spawning and environment, existing-agent authentication, credential handling, and disabled report publishing.
- Process correctness: spawn and exit handling, the five-minute limit, cancellation, stream parsing, arm failure mapping, job terminal states, and temporary directory cleanup.
- Cache correctness: cache key composition and invalidation, exact-match reuse, concurrent requests, record persistence, and package fingerprinting.
- Spec fidelity: Previews requirements, the PreviewRunner/PreviewService/PreviewRequest contracts, T02–T04 acceptance, unsupported and incomplete outcomes, and recorded model/version evidence.

## Round 1 (Workflow `wf_ba6e531f-509`)

Finders: `a4146fcc79ec558b3` (security, 2 candidates), `a5fa2236f595d9649` (process, 1), `a640ec0c5cfeb0ef6` (cache, 1), `a6760ad4a93f5ac90` (spec, 0). Every candidate went to a fresh refuter. None was confirmed.

| ID | Origin | Candidate | Verdict |
| --- | --- | --- | --- |
| B2-R01 | #3 | Codex `probe()`/`runArm()` leave a temp directory when app-server connect fails (`codex.ts` ~150, ~194) | Refuted by `a5b5c67edf40e7435`. Reproduced with a fake `codex` binary, but the directories are empty, errors still propagate, and no PRD rule covers them. Same class as B1-11. Optional hygiene fix recorded. |
| B2-R02 | #3 | Claude `runCase` leaves its temp plugin directory if case setup throws (`claude.ts` ~109) | Refuted by `a97d4be0f5aa67b55`. The only input is a package `preparePackage` just copied into an app-owned `0700` directory, so no normal caller can make setup throw. |
| B2-R03 | #2 | Quitting during a preview leaves its record at `running` (`service.ts` ~227) | Refuted by `a3502c29d968f4a02`. The quit path is not in this batch; at the stack tip no IPC call lists previews, `findPreview` returns only complete rows, and the busy flag resets on launch. |
| B2-R04 | #3 | Claude arms inherit the real `HOME`, exposing personal `CLAUDE.md`, skills, and hooks (`claude.ts` ~90) | Refuted by `a429a8f4af6c49b0b`. With canaries in a throwaway home, a fake API key, and a local capture server (no live call, no real login), `claude plugin eval` 2.1.270 ran the child in its own sealed home and no canary reached the model request. |

## Verification and status

- Batch tree `2243766`: `tsc --noEmit` passed; `vitest run` passed 59 tests across 6 files. No fix was made, so no propagation or push of code was needed. No live adapter check was rerun: adapter code did not change and the refuters used fake agents or a local capture server.
- Batch 2 closed after round 1 under the 2026-09-25 rules. Next batch: 3, PR #4.
