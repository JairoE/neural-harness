# Personal release verification

Updated: 2026-09-24.

## Status

The automated Apple Silicon release gate passes and the usable MVP is installed
at `~/Applications/Skill Manager.app`. Full v1 release verification remains
pending on three user-assisted pilot checks: visual first-run setup while the Mac
is unlocked, logout/login startup, and adoption/update/rollback of one explicitly
chosen real standalone skill. No existing skill installation or login item was
changed during automated verification.

## Environment and artifact

| Item | Observed value |
| --- | --- |
| macOS | 26.4.1 (25E253), arm64 |
| Node / npm | 24.11.0 / 11.6.1 |
| Bundle identifier | `local.skillmanager` |
| ZIP | `out/make/zip/darwin/arm64/Skill Manager-darwin-arm64-0.1.0.zip` |
| ZIP size | 138,726,972 bytes |
| SHA-256 | `c5788218152e3011f16ee2efe40471e1779be744b393d8c725e578a272d521a3` |
| Installation | `~/Applications/Skill Manager.app` |
| Signing | Valid ad hoc signature after clean extraction; public notarization is out of scope |

The archive contains an arm64 `better-sqlite3` Mach-O module, bundled migrations
and renderer assets. Packaging verifies the signature after extracting the ZIP
to a fresh temporary directory. The installed copy also passes strict, deep
signature verification.

## Automated evidence

| Check | Result |
| --- | --- |
| `npm test` | Pass: 20 files, 114 tests |
| `npm run typecheck` | Pass |
| `npm run lint` | Pass |
| `npm run build` | Pass; arm64 app and native dependency prepared |
| `npm run test:e2e` | Pass: development and packaged fixture journeys; live case skipped by default |
| `npm run package -- --arch=arm64` | Pass: ZIP created, ad hoc signed, clean-extraction signature verified |
| `npm run test:packaged` | Pass: 1 deterministic case; explicit live case skipped by default |
| `npm audit --omit=dev` | Pass: zero production vulnerabilities |

The packaged deterministic journey covers first launch, SQLite persistence after
restart, discovery, readable saved comparison output, selected installation into
a disposable home whose path contains spaces, close-to-menu-bar behavior, and a
missing-executable diagnostic. The broader fixture journey also covers a source
update alert and rollback/recovery behavior.

## Packaged live matrix

The explicit packaged run passed on 2026-09-24. It used existing supported agent
sign-ins, disposable app and agent directories, sequential baseline/treatment
arms, scoped reference access, and no publishing.

| Agent | CLI | Actual model | Result |
| --- | --- | --- | --- |
| Codex | 0.156.1 | `gpt-6-astra` | Complete baseline and treatment; native activation and scoped reference read |
| Claude Code | 2.1.270 | `claude-sonnet-5` | Complete baseline and treatment; native activation and scoped reference read |

The normally installed Codex at `~/.local/bin/codex` is 0.148.0. It remains
unchanged; the live gate used the repository-local 0.156.1 executable explicitly.
The installed app can use the normal CLI's default supported model, while the
recorded `gpt-6-astra` evidence depends on the verified newer executable.

## Security and tooling notes

Production dependencies report zero vulnerabilities. A full development audit
reports 25 transitive findings in the Electron Forge packaging toolchain: 3 low,
21 high, and 1 critical. They are absent from the runtime dependency audit and
the packaged app includes only the bundled application plus `better-sqlite3`.
Current Forge releases expose no automatic remediation for this dependency chain.

Vite emits forward-compatibility warnings for TypeScript config loading, and the
Forge Vite plugin emits an `inlineDynamicImports` deprecation warning. Both builds
and release verification pass; these are tracked as toolchain maintenance rather
than personal-MVP blockers.

## Pending manual pilot

- Unlock the Mac and review the first-run setup screen. The bundle was launched,
  but visual inspection could not continue while the session was locked.
- Enable Launch at login in setup, verify the app after a user-performed
  logout/login, notification navigation, menu-bar reopen, and Quit.
- Select one real standalone skill in the app, adopt it only for the chosen
  destinations, verify its backup, then exercise update and rollback.

Until these checks pass, the artifact is a usable MVP and the v1 release gate is
recorded as pending rather than complete.
