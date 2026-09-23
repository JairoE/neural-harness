# ADR 0001: Local desktop and managed skill library

Status: accepted from the design reviewed on 2026-09-23.

## Context

The first user needs skill maintenance across Codex and Claude Code on one Mac.
The app needs local filesystem access, existing agent authentication, background
checks, and desktop notifications. The main failure to avoid is inconsistent or
lost installations after an update.

## Decision

Use Electron, React, TypeScript, and SQLite. Keep records and versioned repository
snapshots on the Mac. Use typed desktop messages rather than a public HTTP API.
The renderer does not receive arbitrary filesystem or process execution access.

Give each managed skill one active-version pointer. Link each selected agent's
global skill destination to that pointer. Update the pointer only after the new
snapshot passes validation. Keep an operation journal and recover pending changes
after interruption. Keep original-installation backups outside agent discovery
directories.

Keep installation adapters separate from preview runners. Use the installed
Codex and Claude Code tools and their own authentication mechanisms. Both preview
runners are required for the first release.

The desktop process remains in the menu bar when its window closes. Login startup
is optional. For the personal build, use a per-user LaunchAgent that starts the
installed app in background mode at login. Do not set KeepAlive, so explicitly
quitting remains effective. The app owns only its own LaunchAgent file.

## Alternatives considered

- Separate copies in each agent folder would require multi-destination updates
  and allow divergence between copies.
- A browser dashboard would still require a local process to install skills and
  run previews.
- A hosted dashboard with a local helper adds account, hosting, and connectivity
  concerns that do not serve the first user's single-Mac requirement.

## Consequences

Links provide one version switch for every managed destination of a skill.
The app must verify ownership before changing links and detect edits to managed
contents. Uninstalling a link does not delete original backups.

Existing plugin-managed skills remain external. This app does not take over
plugin caches or install the plugin's hooks and connected services.

The initial release depends on the user's installed agent versions. Live checks
must prove both preview adapters work before release. Future incompatibility
produces an actionable unsupported-version state rather than an unsafe fallback.

Login startup needs a packaged app at a stable path. The personal install target
is `~/Applications/Skill Manager.app`. This avoids relying on public distribution
credentials during the personal release. Public signing and notarization need a
separate release decision.

## References

- [Codex local skills and links](https://learn.chatgpt.com/docs/build-skills)
- [Codex app-server interface](https://learn.chatgpt.com/docs/app-server)
- [Claude Code skills](https://code.claude.com/docs/en/skills)
- [Claude Code evaluation runner](https://code.claude.com/docs/en/plugin-evals)
- [Electron process isolation](https://www.electronjs.org/docs/latest/tutorial/security)
- [Electron login-item behavior](https://www.electronjs.org/docs/latest/api/app#appsetloginitemsettingssettings)

These sources informed planning. Recheck the installed versions' behavior in the
adapter verification tasks; documentation is not live-test evidence.
