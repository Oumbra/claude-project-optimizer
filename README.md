# claude-project-optimizer

One installer that sets up [Claude Code](https://claude.com/claude-code) to spend fewer tokens: a multi-model workflow,
a status line, RTK, Caveman and context-saving rules. Windows, Linux and macOS. It removes what it added, and only that.

## What gets installed

`<claude>` is `CLAUDE_CONFIG_DIR` if set, otherwise `~/.claude`.

| Component | What it adds | Where |
| --- | --- | --- |
| `workflow` | five sub-agents (`Explore`, `verificateur`, `realisateur`, `expert`, `architecte`) | `<claude>/agents/` |
| | the model routing rules | `<claude>/CLAUDE.md` |
| | `env.CLAUDE_CODE_SUBAGENT_MODEL` = `sonnet`, the default for sub-agents that name no model | `<claude>/settings.json` |
| `statusline` | the `statusLine` setting | `<claude>/settings.json` |
| | its scripts | `~/.claude-project-optimizer/` |
| | instructions to declare long-running jobs | `<claude>/CLAUDE.md` |
| `rtk` | the [RTK](https://github.com/rtk-ai/rtk) program, if `rtk` is not in the `PATH` | installed by winget, or in `~/.local/bin` |
| | a `PreToolUse` hook on `Bash` (`rtk hook claude`) | `<claude>/settings.json` |
| | shell usage rules | `<claude>/CLAUDE.md` |
| `caveman` | the [Caveman](https://github.com/JuliusBrussee/caveman) plugin, if absent | installed by `claude plugin` |
| | style rules | `<claude>/CLAUDE.md` |
| `contexte` | context-saving and compaction rules | `<claude>/CLAUDE.md` |
| | `BASH_MAX_OUTPUT_LENGTH`, `MAX_MCP_OUTPUT_TOKENS`, `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS` | `env` in `<claude>/settings.json` |
| | 14 `Read` deny rules (dependencies, build output, lock files, minified files) | `permissions.deny` |

Each component puts its instructions in its own marked block. The rest of your files is left alone.

## Requirements

- Claude Code
- Node.js 18 or later, in the `PATH`
- git, to clone this repository

## Install

```sh
git clone https://github.com/Oumbra/claude-project-optimizer
cd claude-project-optimizer
```

| System | Command |
| --- | --- |
| Windows | `powershell -ExecutionPolicy Bypass -File install.ps1` |
| Linux, macOS | `./install.sh` |

Without options, a menu lists the components and their state. Restart any open session afterwards.
To update, run `git pull`, then the installer again: it does not create duplicates. The installer's messages are in
French.

| Option | Effect |
| --- | --- |
| `--all` | Install every component without asking |
| `--components workflow,rtk` | Install these components: `workflow`, `statusline`, `rtk`, `caveman`, `contexte` |
| `--dir <folder>` | Put the instructions in `<folder>/CLAUDE.md` instead of `<claude>/CLAUDE.md`. The folder must exist |
| `--no-download` | Install no external program (RTK, Caveman plugin), only the configuration |
| `--list` | List the components and their state |
| `--help` | Show the help |

`--dir` moves the instructions only: agents and settings stay global. Running again with another `--dir` moves the
blocks. Without `--dir`, blocks already installed stay where they are; use `--dir "$HOME/.claude"` to move them back.
With `--no-download`, the RTK hook is added only if `rtk` is already there.

What you already have wins:

- An `env` setting with another value is kept, and reported.
- An agent file with the same name and another content is kept, and reported. So is one of ours that you edited.
- An existing `rtk hook claude` hook is not added twice.
- A status line you already had is replaced, and restored when you uninstall.
- A `settings.json` that is not strict JSON, or has an unexpected structure, is reported and left untouched.

## How the workflow works

The main session rates each task itself and delegates it to the cheapest suitable level.

| Level | Signs | Who does it |
| --- | --- | --- |
| 0. Immediate | small change, known file, short command | main session, no delegation |
| 1. Mechanical | search, read, summarize; tests, build or lint with long output | `Explore` or `verificateur` (Haiku, `medium`) |
| 2. Scoped | clear specification, pattern already in the code, easy to test | `realisateur` (Sonnet, `medium`) |
| 3. Scoped but delicate | clear specification, but several linked modules or many edge cases | `realisateur` with `effort: high` |
| 4. Hard | unknown cause, concurrency, security, data migration, complex algorithm | `expert` (Opus, `high`) |
| 5. Hard architecture | several modules or services, choices costly to reverse, conflicting constraints | `architecte` (Opus, `high`), then each part at its own level |

You only give the task: you never have to pick a model or an effort level. The main session splits compound tasks, hands
out the parts, checks the result and puts it together. `architecte` designs and splits the work, it writes no code. You
are asked only about product choices, and before anything irreversible, published or deployed.

Escalation rules:

- Between two levels: the lower one if tests catch mistakes quickly, otherwise the higher one.
- Risk of data loss or security flaw: level 4, even for little code.
- On failure: one level up, passing the exact error and what was tried. No second try at the same level, unless the
  specification was at fault.
- `xhigh`: automatic in two cases only, after `expert` failed at `high`, or for a hard architecture that is very costly to
  reverse. `max`: only when you ask.
- Every delegation at levels 2 to 5 is announced in one line.

## Status line and progress bars

It shows the git branch, model and effort, context use, 5-hour and 7-day quotas of a subscription, the weekly Fable
quota (from 1%), the Caveman mode, then one bar per background job.

```sh
node ~/.claude-project-optimizer/progress.mjs start images 89 --label "Build images" --glob 'out/*.png'
```

Progress is read from a log file (`--log`, with or without `--pattern`), from the files produced (`--glob`), or from
calls to `progress.mjs tick`. A bar appears in the sessions opened in the same folder and disappears once the total is
reached. Run the command without arguments for the full help, in French.

It is compatible with [harness-statusline](https://github.com/Oumbra/harness-statusline): jobs declared with its
`progress` command are shown too. Only one status line can be active, the last one installed. Uninstall them in the
reverse order of installation, otherwise this uninstaller may restore a command whose scripts are gone.

## RTK and Caveman

Both are third-party projects under the Apache-2.0 license. They are installed from their official source and are not
redistributed here.

- [rtk-ai/rtk](https://github.com/rtk-ai/rtk) condenses the output of shell commands. On Windows:
  `winget install --id rtk-ai.rtk -e`. On Linux and macOS: the official
  [install script](https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh), which checks the SHA-256
  sum and installs into `~/.local/bin`. **The default edition of RTK also contains code under BUSL-1.1.** The Linux and
  macOS installation asks for the OSS edition (`RTK_EDITION=oss`); the winget package on Windows is the default
  edition.
- [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) makes answers shorter. It is installed with
  `claude plugin marketplace add JuliusBrussee/caveman` and `claude plugin install caveman@caveman`.

## Context savings

The `contexte` component asks Claude to search before reading, not to read a file twice, to edit rather than rewrite,
to run targeted tests and to hand verbose work to sub-agents. It also caps the size of command, MCP and file read
outputs, blocks reads of generated files and says what to keep on compaction.

## Uninstall

| System | Command |
| --- | --- |
| Windows | `powershell -ExecutionPolicy Bypass -File uninstall.ps1` |
| Linux, macOS | `./uninstall.sh` |

Options: `--all`, `--components a,b`, `--list` (show what would be removed, change nothing), `--help`.

The installer records every change in `~/.claude-project-optimizer/installation.json`, and the uninstaller works from
that record alone:

- Only the settings, list entries, hooks and blocks that were added are removed. Changes you made afterwards are kept.
- Files and folders it created are deleted, unless they now hold something else.
- Your files are copied to `*.avant-claude-project-optimizer` before the first change. The copy is deleted when the
  last component using the file is removed.
- The Caveman plugin is uninstalled only if this installer installed it. Its marketplace stays declared.
- **The RTK program is never uninstalled.** If this installer installed it, the command to remove it is shown.

## Network access and credentials

The installation downloads RTK (winget or the RTK script) and the Caveman plugin (through Claude Code), unless
`--no-download` is used.

Claude Code does not pass the Fable quota to the status line. The script therefore reads your Claude Code OAuth token
(`~/.claude/.credentials.json`, or the keychain on macOS) and queries `https://api.anthropic.com/api/oauth/usage` at most
once a minute. The token is sent only to Anthropic. This API is undocumented and may change; if it does, only the `Fable`
item disappears. No request is made if Claude Code uses an API key, another provider or a local model.

## Limits

- **The installed instructions are written in French.** Agents answer in your language.
- The workflow is a set of instructions, not an enforced mechanism: Claude usually follows them, nothing guarantees it.
- The main session does not change its own model or effort. Recommended: Opus, effort `medium`.
- Cloud sessions do not read `~/.claude`.
- **No savings figure has been measured for this combination**, so none is claimed.
- Another program also named `rtk` in the `PATH` would be taken for RTK. `rtk gain` tells them apart.

## Test status

Run the automated tests with `node --test`. They use a throwaway home folder and fake `claude`, `winget` and `curl`
programs, and make no network access.

Run on 2026-12-25:

| System | Node.js | Result |
| --- | --- | --- |
| Windows 11 | 24.6.0 | 27 passed, 1 skipped (`.sh` launchers) |
| Ubuntu 22.04 (WSL) | 22.11.0 | 27 passed, 1 skipped (`.ps1` launchers) |

Real installations and removals were also checked the same day, in throwaway home folders: the Caveman plugin on Windows
(Claude Code 2.1.358), and RTK 1.4.0 with its official script on Ubuntu.

The GitHub Actions workflow runs the automated tests on Linux, macOS and Windows with Node.js 18 and 24. Not tested by
hand yet: macOS, the RTK installation through winget, the interactive menu, and a full Claude Code session on an
installed profile.

## License

[MIT](LICENSE)
