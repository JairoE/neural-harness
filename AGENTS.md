# Working in Skill Manager

## Sources of truth

Read [the product PRD](docs/product/PRD.md), then the relevant feature PRD and its
implementation plan. The current feature is
[Skill Manager v1](docs/features/skill-manager-v1/PRD.md).
The feature PRD owns requirements. The plan owns implementation order and tests.

## Current phase

The repository kickoff contains documentation only. Do not begin application
implementation solely because the specification files exist. Start when the user
requests implementation. Do not repeat the completed product interview.

## Working rules

- Use short-lived `codex/` branches and one reviewable behavior per commit.
- Preserve the approved scope, including real previews in both supported agents.
- Test filesystem changes against temporary home and agent directories.
- Keep real installation adoption behind the app's explicit selection flow.
- Never modify plugin caches or installations owned by another manager.
- Keep model calls explicit. Automated tests use fake agents by default.
- A skipped live preview check is not evidence that an adapter works.
- Do not publish preview reports or create remote repositories as a side effect.
- Use the existing agent's authentication mechanism. Do not put credentials in
  this repository, the app database, logs, or renderer messages.
- Update requirements and implementation documents when behavior changes.

## Documentation

- `docs/product/PRD.md`: product vision, global constraints, feature index.
- `docs/features/<feature-slug>/PRD.md`: testable feature requirements.
- `docs/features/<feature-slug>/implementation-plan.md`: linked execution plan.
- `docs/adr/`: accepted cross-feature or costly-to-reverse decisions.
- `docs/archive/`: superseded documents.

Introduce application test and build commands as implementation begins. The
commands listed in the plan are planned commands, not commands available in this
documentation-only checkout.
