# Operations

## Install and launch

The personal bundle is installed at `~/Applications/Skill Manager.app`. To
install a freshly built archive:

```sh
mkdir -p "$HOME/Applications"
ditto -x -k \
  "out/make/zip/darwin/arm64/Skill Manager-darwin-arm64-0.1.0.zip" \
  "$HOME/Applications"
open "$HOME/Applications/Skill Manager.app"
```

The app is ad hoc signed for this Mac. It is not notarized for public
distribution.

## First run

Setup scans the standard Codex and Claude Code global skill locations without
changing them. Detected entries start unchecked. Select only standalone skills
you want Skill Manager to adopt. Entries owned by plugins, another manager, or an
external link stay blocked.

Login startup and notifications are proposed during setup and applied only when
setup completes. Closing the main window keeps the app available from the menu
bar. Use Quit to stop background checks and active preview work.

## Agent executables

The packaged app does not assume Finder has an interactive shell `PATH`. It uses
an explicit override during verification, then a saved path, followed by these
common locations:

- `~/.local/bin/codex` and `~/.local/bin/claude`
- `~/.npm-global/bin/codex` and `~/.npm-global/bin/claude`
- `/opt/homebrew/bin`
- `/usr/local/bin`

Missing or non-executable tools produce a readable diagnostic. Authentication
continues through each agent's existing supported sign-in; Skill Manager does not
copy or store credentials.

## Local data and recovery

App-owned state lives under `~/Library/Application Support/Skill Manager`:

- `registry.sqlite`: settings, sources, versions, activity, and journals
- `snapshots/`: immutable downloaded source revisions
- `backups/`: originals retained during selected adoption
- `previews/`: private, local comparison data
- `logs/`: bounded redacted diagnostics

Managed global destinations point through one app-owned active version. Update,
rollback, removal, and interrupted-operation recovery verify ownership before
changing a destination. If evidence no longer matches, the app pauses the skill,
keeps the last working version and backup, and reports that attention is needed.

The login item is app-owned at
`~/Library/LaunchAgents/local.skillmanager.plist`. Disabling Launch at login
removes only that entry.

## Troubleshooting

- If a preview reports a missing executable, confirm the agent is executable in
  one of the locations above and relaunch the app.
- If authentication is unavailable, sign in with the agent's own CLI and rerun
  the comparison explicitly.
- If an update pauses, review the active and upstream versions in My Skills;
  accept the reviewed upstream version, resume, or roll back.
- If startup status reports an error, leave the app installed at
  `~/Applications/Skill Manager.app`, disable Launch at login, then enable it
  again from Settings.
- Diagnostics intentionally omit credentials, prompts, and model output.
