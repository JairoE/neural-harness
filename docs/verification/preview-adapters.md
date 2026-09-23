# Preview adapter verification

Updated: 2026-09-23.

## Release gate status

The two-agent live gate is **blocked**. The Codex pair passes. Claude Code
2.1.270 is installed and supports the required local evaluation command, but its
native authentication probe reports `loggedIn: false` after API-key environment
variables are removed. The Claude baseline and treatment were therefore not run.
This is a failed gate, not a skipped passing check, and T05 must not start.

## Deterministic verification

Command: `npm test && npm run typecheck && npm run lint`

- 49 tests pass, including private Claude case generation, exclusion of upstream
  executable/plugin components, free transcript graders, real-result parsing,
  native activation evidence, unsupported versions, missing sign-in,
  cancellation, and deadlines.
- Claude prompt suggestions use a separate empty-plugin case with no enabled
  tools. Comparisons allow only Read, Glob, Grep, and Skill.
- Both adapters strip API-key environment variables. Claude keeps temporary
  traces and local reports under private app-owned preview storage, reads bounded
  trace files, passes `--no-publish` and `--no-scaffold`, and removes the run
  directory afterward.
- `npm audit --omit=dev --audit-level=high` reports zero vulnerabilities.

## Live matrix

Command:

```text
SKILL_MANAGER_LIVE_TESTS=1 \
SKILL_MANAGER_CODEX_PATH="$PWD/.local/agent-tools/node_modules/.bin/codex" \
npm run test:live:previews
```

| Agent | CLI | Actual model | Baseline | Treatment | Evidence | Result |
| --- | --- | --- | --- | --- | --- | --- |
| Codex | 0.156.1 | gpt-6-astra | Complete; no skill or reference | Complete | Native skill input, scoped `references/style.md` read, required fixture markers | Pass |
| Claude Code | 2.1.270 | Not run | Not run | Not run | Native auth probe returned signed out with credential environment removed | Fail |

The live run used the app-owned fixture, disposable home and preview directories,
the agents' supported authentication mechanisms, sequential arms, and a
300-second deadline. It did not change installations, plugin caches, project
files, or login state. Raw prompts and transcripts are not committed.

## Resume condition

Sign in through Claude Code's own `/login` flow, then rerun the exact live matrix.
The gate passes only when Claude produces a complete baseline with no activation
and a treatment with native Skill activation, the required fixture markers, the
same resolved model in both arms, and locally scoped reference access.
