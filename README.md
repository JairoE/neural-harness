# Skill Manager

A planned Mac desktop app for discovering agent skills, managing their global
installations, and keeping selected skills current across Codex and Claude Code.

The first version is for personal use on one Apple Silicon Mac. It follows public
GitHub repositories and offers saved, real comparisons of text and code responses
with and without a skill, using either agent's existing sign-in.

## Project status

This repository contains the product requirements and implementation plan.
Application implementation has not started. There is no runnable app yet.

## Read the plan

- [Product PRD](docs/product/PRD.md) records the durable product direction.
- [V1 feature PRD](docs/features/skill-manager-v1/PRD.md) is the requirements source of truth.
- [V1 implementation plan](docs/features/skill-manager-v1/implementation-plan.md) defines tasks, interfaces, tests, and commit boundaries.
- [Architecture decision](docs/adr/0001-local-desktop-and-managed-library.md) records the desktop and installation ownership model.
- [Repository guidance](AGENTS.md) explains the documentation convention and working rules.

The next step is review of these written artifacts followed by explicit
authorization to implement. The planning kickoff does not authorize importing or
changing existing agent installations.

## Documentation convention

Product direction lives in `docs/product/PRD.md`. Independently shippable features
live under `docs/features/<feature-slug>/`, with a PRD and a linked implementation
plan. Cross-feature technical decisions live in `docs/adr/`. Superseded material
belongs in `docs/archive/`.

Start implementation branches with `codex/`. Update the PRD and plan together
when an accepted requirement changes.
