# Preview adapter verification

Updated: 2026-09-24.

## Release gate status

The two-agent live gate **passes**. Codex and Claude Code each completed an
isolated baseline/treatment pair through their native sign-ins. Both baselines
had no skill activation or reference access. Both treatments proved native skill
activation, read only the selected skill's bundled reference, and produced the
fixture's required output markers.

## Deterministic verification

Command: `npm test && npm run typecheck && npm run lint`

- 50 tests pass, including private Claude case generation, exclusion of upstream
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
| Claude Code | 2.1.270 | claude-sonnet-5 | Complete; no skill or reference | Complete | Native Skill tool call, scoped `format-answer/references/style.md` read, required fixture markers | Pass |

The live run used the app-owned fixture, disposable home and preview directories,
the agents' supported authentication mechanisms, sequential arms, and a
300-second deadline. It did not change installations, plugin caches, project
files, or login state. Raw prompts and transcripts are not committed.

Claude's evaluator creates a sealed temporary trace directory under the operating
system temp root. The adapter accepts only the evaluator's exact
`e-*/out/trace.jsonl` shape, verifies ownership and size, parses the trace, and
removes it before returning.

## Packaged composition

The explicit packaged-service check passed on 2026-09-24 using the ad hoc signed
arm64 app. Codex CLI 0.156.1 again resolved `gpt-6-astra`, and Claude Code 2.1.270
resolved `claude-sonnet-5`. Both baseline/treatment pairs completed with native
activation and scoped reference evidence. The fixture home was disposable, no
skill installation or login item changed, and no report was published. See the
[personal release record](personal-release.md) for the artifact and full T11 gate.
