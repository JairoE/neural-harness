# Development

Use Node.js 24.11 or newer and npm. Install pinned dependencies with `npm ci`.

- `npm test`: deterministic Vitest tests with fake agents and disposable homes.
- `npm test -- tests/storage.test.ts`: run a focused test file.
- `npm run typecheck`: strict TypeScript check.
- `npm run lint`: ESLint check.
- `npm run start`: launch the development Electron app.
- `npm run build`: build an unpacked Apple Silicon app.
- `npm run test:e2e`: run the fixture-backed desktop and packaged journeys.
- `npm run package -- --arch=arm64`: create the ad hoc signed personal ZIP and
  verify its signature after clean extraction.
- `npm run test:packaged`: verify launch, SQLite persistence, readable comparison
  output, close-to-menu-bar behavior, and missing executable diagnostics.

Live agent verification is always explicit:

```sh
SKILL_MANAGER_LIVE_TESTS=1 \
SKILL_MANAGER_CODEX_PATH=/absolute/path/to/codex \
SKILL_MANAGER_CLAUDE_PATH=/absolute/path/to/claude \
npm run test:live:previews
```

To run the same gate through the packaged service composition:

```sh
SKILL_MANAGER_LIVE_TESTS=1 \
SKILL_MANAGER_CODEX_PATH=/absolute/path/to/codex \
SKILL_MANAGER_CLAUDE_PATH=/absolute/path/to/claude \
npx playwright test tests/e2e/packaged.spec.ts -g "both real preview adapters"
```

Ordinary tests never invoke a model or mutate the real home. Filesystem services
receive explicit `AppRoots`; tests create disposable home, agent, snapshot,
backup, preview, and log directories. Private live prompts and transcripts stay
outside Git.

SQLite migrations run transactionally before the registry is exposed. Forge
bundles migrations and renderer assets, includes and rebuilds native SQLite for
arm64, ad hoc signs the personal app, and checks the ZIP in a fresh temporary
directory. macOS Desktop file-provider metadata is excluded from release
verification.

The production dependency audit is clean. The development-only Electron Forge
toolchain currently reports upstream transitive audit findings; exact counts and
the release decision are recorded in the
[personal release record](verification/personal-release.md).
