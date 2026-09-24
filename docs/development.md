# Development

Use Node.js 24.11 or newer and npm. Install dependencies with `npm ci`.

- `npm test`: deterministic Vitest tests. No live models or actual home mutations.
- `npm test -- tests/storage.test.ts`: run a focused test file.
- `SKILL_MANAGER_LIVE_TESTS=1 npm run test:live:previews`: run the explicit,
  bounded real-agent matrix with existing agent sign-ins. Set
  `SKILL_MANAGER_CODEX_PATH` or `SKILL_MANAGER_CLAUDE_PATH` to a verified
  executable when needed. `SKILL_MANAGER_CLAUDE_MODEL` defaults to `sonnet`.
- `npm run typecheck`: strict TypeScript check.
- `npm run lint`: ESLint check.
- `npm run start`: launch the local Electron app in development mode.
- `npm run build`: build the renderer and an unpacked Apple Silicon app.
- `npm run test:e2e`: launch the built desktop app against a disposable home and
  verify setup and dashboard navigation without model calls.

The desktop app is available from T09. Release packaging, installation, and the
personal Mac verification record are completed in T11. See
[progress](progress.md) for the current resumable checkpoint.

All filesystem services receive explicit `AppRoots`. Tests create a disposable
home with `tempHome()` and remove it after closing database handles. Source
snapshots and private preview data belong under the injected app data directory.
SQLite migrations run transactionally before the registry is exposed. The schema
keeps one active revision per skill, referenced by all of its destinations.

Dependencies are pinned in `package-lock.json`. The initial setup was verified
on Node 24.11.0 with SQLite persistence/reopen tests. Runtime API references:
[better-sqlite3](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md),
[Vitest](https://vitest.dev/guide/), and
[typescript-eslint compatibility](https://typescript-eslint.io/users/dependency-versions/).

Do not copy authentication files or log credentials. Keep live agent transcripts
outside the repository. Ordinary tests must never invoke a real model.
