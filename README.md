# Skill Manager

Skill Manager is a personal Apple Silicon Mac app for discovering public agent
skills, comparing their effect with real Codex or Claude Code responses, and
managing selected global installations from one local library.

## MVP status

The usable MVP is packaged and installed at `~/Applications/Skill Manager.app`.
It supports setup, read-only installation detection, public GitHub discovery,
explicit saved comparisons, selected installation for Codex and Claude Code,
weekly source checks, activity, rollback, recovery, and project-copy guidance.

The automated release gate passes. The user-assisted logout/login check and the
pilot adoption of one chosen real standalone skill remain pending, so the full v1
release verification is not yet marked complete. See the
[personal release record](docs/verification/personal-release.md).

## Run the app

Open `~/Applications/Skill Manager.app` from Finder, or run:

```sh
open "$HOME/Applications/Skill Manager.app"
```

On first launch, Skill Manager lists detected skills without selecting them.
Choose only the standalone skills you want the app to manage. Plugin-managed and
externally owned entries remain outside its control.

## Build and verify

Use Node.js 24.11 or newer.

```sh
npm ci
npm test
npm run typecheck
npm run lint
npm run build
npm run test:e2e
npm run package -- --arch=arm64
npm run test:packaged
```

The personal ZIP is written to
`out/make/zip/darwin/arm64/Skill Manager-darwin-arm64-0.1.0.zip`. Packaging
ad hoc signs the app and verifies the ZIP after a clean extraction. Public
distribution and Apple notarization are outside this personal release.

## Documentation

- [Operations](docs/operations.md) covers installation, data, startup, recovery,
  and troubleshooting.
- [Development](docs/development.md) lists local and live verification commands.
- [Product PRD](docs/product/PRD.md) records the durable product direction.
- [V1 feature PRD](docs/features/skill-manager-v1/PRD.md) owns requirements.
- [V1 implementation plan](docs/features/skill-manager-v1/implementation-plan.md)
  owns implementation order and release gates.
- [Progress](docs/progress.md) is the resumable implementation checkpoint.
