# Skill Manager product PRD

Status: product intent confirmed in the planning conversation.
Recorded: 2026-09-23.

## Product vision

Choose useful agent skills once and keep their origins, versions, and global
installations under control. The dashboard should remove manual maintenance and
help the user decide which skills belong in their setup.

The initial user is the owner of this repository. The product should be suitable
for later distribution to individual developers. Team administration is a
separate future product decision.

## Problem and user value

Skills arrive from different repositories and installers. Their sources become
hard to recover, copies drift across agents, and new upstream skills are easy to
miss. Reading a skill's description also gives limited evidence of its effect.

Skill Manager records provenance, owns explicitly adopted installations, checks
sources for changes, and shows real before/after examples when the user requests
them. Maintenance is the primary value. Discovery and previews support selection.

## Product principles

- The user chooses the skills and agent destinations the app manages.
- Repository ownership, installation ownership, and version status stay visible.
- Preserve a working installation when an update cannot be completed.
- Present actual preview evidence with its agent, model, and version context.
- Model usage starts through an explicit user action.
- Prefer local storage and existing agent sign-ins for the personal product.
- Keep existing application conversations distinct from installed files. Updating
  a file cannot guarantee that an already-running agent forgets older content.

## Global constraints

The v1 feature PRD defines the release-specific constraints and acceptance tests.
These product constraints apply across features:

- Do not silently overwrite an installation owned by a user or another manager.
- Keep source provenance and the ability to recover from managed updates.
- Never present simulated responses as real agent output.
- Keep credentials and private prompt content out of diagnostic logs.
- Change scope through an explicit requirements revision.

## Success

The user can find a public repository, choose a skill, inspect a real comparison,
install it globally into selected agents, and see a later upstream update reach
every managed destination. The user can inspect an update failure or restore a
previous version without manually reconstructing installation history.

## Feature index

| Feature | Status | Requirements | Implementation |
| --- | --- | --- | --- |
| Personal Mac v1 | Planned; design approved in conversation | [PRD](../features/skill-manager-v1/PRD.md) | [Plan](../features/skill-manager-v1/implementation-plan.md) |

## Future boundaries

Private sources, additional operating systems, more agents, automatic project
updates, multiple computers, teams, and richer artifact previews need separate
feature PRDs. They are not implicit requirements of v1.
