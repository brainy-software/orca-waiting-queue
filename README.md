# Waiting Queue for Orca

**English** | [日本語](README.ja.md)

[![version](https://img.shields.io/github/v/tag/brainy-software/orca-waiting-queue?label=version)](https://github.com/brainy-software/orca-waiting-queue/tags) [![license: MIT](https://img.shields.io/github/license/brainy-software/orca-waiting-queue)](LICENSE) [![stars](https://img.shields.io/github/stars/brainy-software/orca-waiting-queue)](https://github.com/brainy-software/orca-waiting-queue/stargazers) ![Orca 1.4.248 or later](https://img.shields.io/badge/Orca-1.4.248%2B-informational)

See every agent session that is **waiting for you**, in one place. Orca plugin.

When you run many agent sessions (Claude Code, Codex and others) across several projects and machines, it is hard to tell which session is asking you a question or waiting for a permission. Waiting Queue lists them in a sidebar panel and counts them in the status bar.

![The panel lists the sessions that are waiting for you, oldest first](assets/panel.png)

![The status bar counter](assets/statusbar.png)

*The screenshots show invented sessions, with Orca set to Japanese. The interface is English by default.*

- **Sidebar panel "Waiting"**: one row per waiting session with the project, the session name, how long it has been waiting, the machine, and the first line of the question (up to 120 characters).
- **Status bar counter**: "Waiting 3". Shown as a warning when something is waiting.
- **Other machines too**: sessions on the Orca servers you have paired (shown by `orca environment list`) are included, with the first line of each question.
- Rows disappear by themselves when the session goes back to work, finishes or is closed.
- Press a row of **this Mac** to jump to that session. Sessions on another machine cannot be opened from this window (Orca does not switch your screen for them), so the panel tells you which session to open in the sidebar.
- English by default; Japanese when Orca is set to Japanese.

## Install

```sh
orca plugin install brainy-software/orca-waiting-queue
```

Orca asks you to approve the plugin first. It runs as a `trusted-worker`: its own Node.js process with your user's access. The plugin itself makes no network connections (reading another machine goes through Orca's own connection to that server). It only runs Orca's own CLI (`orca worktree ps`, `orca environment list`, `orca terminal list`, `orca terminal switch`). Its only declared capability is `storage:own`, to remember the language.

Requires Orca 1.4.248 or later. The plugin looks for the Orca CLI at `/Applications/Orca.app/Contents/Resources/bin/orca` (macOS). On other systems, or if Orca is installed elsewhere, set the `ORCA_CLI` environment variable to the path of the CLI.

## How it works

Every 5 seconds the plugin runs `orca worktree ps --json` for this Mac and for each paired environment, and lists the agents whose state is `waiting` or `blocked`. The list is rebuilt on every read. If one machine cannot be reached, its last rows stay and the panel says so. If the Orca CLI is not found, set the `ORCA_CLI` environment variable to its path.

The output of the Orca CLI is not a documented interface. If an Orca update changes it, a machine shows as "Cannot reach" until the plugin is updated.

## Limitations

- A question can take up to about 5 seconds to show up.
- Sessions on another machine can be listed but not opened from this window.
- For permission prompts (as opposed to questions), the text shown is "tool: first line of its input"; this is less tested.

## Development

```sh
orca plugin test .
npx -y -p typescript tsc -p . --noEmit   # after `orca plugin types .`
```

## License

MIT. See [LICENSE](LICENSE). 日本語: [README.ja.md](README.ja.md)
