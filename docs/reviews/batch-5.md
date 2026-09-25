# Batch 5 review: PRs #7–8 activity, notifications, startup, desktop lifecycle, IPC, and setup

Status: paused by the user on 2026-09-25 during round 1. Nothing is confirmed or fixed yet.

| PR | Head branch | Actual base | Reviewed head |
| --- | --- | --- | --- |
| #7 | `codex/activity-platform` | `codex/weekly-updates` (`ce6d392`) | `00978ad` |
| #8 | `codex/desktop-dashboard` | `codex/activity-platform` (`00978ad`) | `a1a5cc2` |

## Round 1 attempts

- `wf_5fb2ddfa-091` and `wf_fd93f54d-896`: void. All four finders failed on the account spend limit.
- `wf_a9ea74ec-db5`: finders `a5645fe8b4ef5337b` (lifecycle), `a1254b4a981133e62` (activity, no findings), and `a227b40a2ba1c4c31` (spec) returned. The security finder `a77507a882426eed8` stopped at 18:18 without a result, so the security axis is not covered. Resuming this run with `resumeFromRunId` replays the three finished finders from cache.

## Unverified candidates awaiting refutation

All five are attributed to #8. A first read of the stack tip (`codex/personal-release`) suggests the first four are still present there and the fifth was fixed by #9; none has been reproduced.

| ID | Candidate |
| --- | --- |
| B5-C1 | `src/main/window.ts` shows the window on `ready-to-show` even for a `--background` login launch. |
| B5-C2 | `src/main/main.ts` has no resume-from-sleep listener, so due checks do not run after wake (R12). |
| B5-C3 | A database refusal or migration failure during startup composition leaves no window or visible error. |
| B5-C4 | No single-instance lock; a second launch runs a second scheduler against the same database (R12). |
| B5-C5 | My Skills offers Accept upstream without a review step at `a1a5cc2` (R04); #9 adds Review upstream. |

## Resume steps

1. Refute or reproduce B5-C1 to B5-C5, checking the stack tip because the PRs merge together.
2. Review the Electron and IPC security axis, which no finder covered.
3. Fix confirmed issues on #8, propagate to #9 and #10, and run one fix-only round.
