# Installing AIVV

## Host support

| Host | What works |
| --- | --- |
| [Claude Code](#claude-code) | Reviews and fixes. |
| [Codex](#codex) | Reviews, tested with Codex CLI 0.166.0. A complete fix has not been tested. The plugin needs one extra command, which adds the reviewers. |
| [Antigravity CLI](#antigravity-cli) | Reviews, tested with `agy` 1.5.22 on macOS. A complete fix has not been tested. |
| [Hermes Agent](plugin/.aivv/platform-adapters/hermes-agent.md#setup) | Experimental. Hermes lists the commands. No review or fix has been tested. |

## Requirements

| For | You need |
| --- | --- |
| Everything | Git and Node.js 22 or later |
| HTML reports, `/aivv-view` and parts of `/aivv-fix` | Bash (Git for Windows includes it) and jq 1.6 or later |
| `/aivv-view --tui` | fzf 0.21 or later |
| Updating GitHub issues | The `gh` command, signed in |

## Claude Code

**Install:** run this in a Claude Code session, then restart Claude Code.

```text
/plugin marketplace add iliaim/AIVV
/plugin install aivv@aivv
```

**Check:** `/plugin list` shows AIVV as enabled. Open a project and run `/aivv`. AIVV says what it will review, then starts.

**Update:** run this in a terminal, then restart Claude Code.

```bash
claude plugin update aivv@aivv
```

**Remove:** run `/plugin uninstall aivv` in a session.

AIVV checks every Bash command in all your sessions, to keep its own reviewers to commands that only read. This adds about 40 ms to each command. It does not restrict other commands.

## Codex

**Install:** run this in a terminal, then restart Codex.

```bash
codex plugin marketplace add iliaim/AIVV --ref main
codex plugin add aivv@aivv
bash ~/.codex/.tmp/marketplaces/aivv/scripts/install-codex.sh --agents-only
```

On Windows, the last line is:

```powershell
powershell -ExecutionPolicy Bypass -File "$HOME\.codex\.tmp\marketplaces\aivv\scripts\install-codex.ps1" -AgentsOnly
```

The last line adds AIVV's reviewer and investigator, because a Codex plugin cannot contain agents. Without them, the agent that did the work reviews itself, and the review is marked `same_agent_review`. If the first command printed a different `Installed marketplace root`, use that folder.

**Check:** `codex plugin list` shows `aivv@aivv` as installed and enabled. Open a project and ask: `Review the changes in this repository with AIVV.` AIVV says what it will review, then starts.

**Update:** run this in a terminal, then restart Codex. On Windows, the last line is the PowerShell line above with `-Force` at the end.

```bash
codex plugin marketplace upgrade aivv
bash ~/.codex/.tmp/marketplaces/aivv/scripts/install-codex.sh --agents-only --force
```

**Remove:** run this. Then delete `aivv-reviewer.toml` and `aivv-investigator.toml` from `~/.codex/agents`, and any `.aivv-install-backup.*` folders from `~/.codex`.

```bash
codex plugin remove aivv@aivv
codex plugin marketplace remove aivv
```

Two limits on Codex:

- Reviewers have the same permissions as your session. They are told not to change files, but nothing stops them. To be sure, start Codex with `codex --sandbox read-only`: then nothing changes without your approval.
- Codex's sandbox does not let AIVV write to its [data folders](#your-data), because they are outside your project. Approve the command when Codex asks. After your first review, you can add the folders to `writable_roots` under `[sandbox_workspace_write]` in `~/.codex/config.toml`, so that Codex stops asking.

### Codex without the plugin

Use this to install AIVV for one project only, or if your Codex has no `codex plugin` command. Don't combine it with the plugin, or you get every skill twice.

```bash
git clone --branch main https://github.com/iliaim/AIVV.git
./AIVV/scripts/install-codex.sh
```

On Windows, the last line is:

```powershell
powershell -ExecutionPolicy Bypass -File .\AIVV\scripts\install-codex.ps1
```

This installs the skills, their shared files, the reviewer and the investigator in `~/.codex`, or in `CODEX_HOME` if you set it. Restart Codex.

- **One project only:** go to the top folder of the project and run the script from there with `--scope project` (`-Scope project`). It installs into the project's `.codex` folder. Codex uses the reviewers only in a project that you marked as trusted.
- **Update or repair:** run `git -C AIVV pull`, then the script again with `--force` (`-Force`). It moves the old files to a backup folder and prints its path. Add `--keep-backups 3` (`-KeepBackups 3`) to delete all but the newest three backups.
- **Remove:** in the folder it was installed into, delete `aivv-runtime`, the `aivv` and `aivv-*` folders in `skills`, the two `aivv-*.toml` files in `agents`, and any `.aivv-install-backup.*` folders.

## Antigravity CLI

**Install:** run this in a terminal.

```bash
git clone --branch main https://github.com/iliaim/AIVV.git
agy plugin install ./AIVV/plugin
agy plugin enable aivv
```

**Check:** `agy plugin list` shows AIVV. Start a new session in a project and run `/aivv`. AIVV says what it will review, then starts.

**Update:** run this in a terminal, then start a new session.

```bash
git -C AIVV pull
agy plugin uninstall aivv
agy plugin install ./AIVV/plugin
agy plugin enable aivv
```

**Remove:** run `agy plugin uninstall aivv`.

On macOS, the terminal sandbox can block AIVV's data folder. AIVV then stops and names what was blocked. The [adapter](plugin/.aivv/platform-adapters/antigravity.md#tested-behavior-and-limits) lists what was tested.

## Your data

AIVV collects no usage data. This leaves your computer:

| What | Where it goes | When |
| --- | --- | --- |
| Files, changes and a summary of the session | The model provider that your agent already uses | Every review and fix |
| Search terms and page addresses | Web search and the pages it opens | When a reviewer checks a fact online |
| The file under review, its name and a summary of the session | The other providers that you configured: Anthropic, Google or OpenAI | Only with `--multi-model` or the `multi_model_enabled` setting |
| Issue titles and text | GitHub | Only when you let AIVV update issues |

Reviewers can open any file in the project, not only the ones under review. Multi-model reviews refuse files such as `.env` and private keys, and mask values that look like secrets. They can miss some.

This stays on your computer, in the same place for all hosts:

| What | macOS | Linux | Windows |
| --- | --- | --- | --- |
| Reviews, fix records and calibration | `~/Library/Application Support/AIVV` | `~/.local/state/aivv` | `%LOCALAPPDATA%\AIVV` |
| HTML reports | `~/Library/Caches/AIVV` | `~/.cache/aivv` | `%LOCALAPPDATA%\AIVV\cache` |
| Settings | `~/.aivv/config.json` | `~/.aivv/config.json` | `~/.aivv/config.json` |

On Linux, AIVV follows `XDG_STATE_HOME` and `XDG_CACHE_HOME`. In a project, it writes to an `.aivv` folder only if you ask for project settings (`--setup --project`) or test files (`--runtime`).

Records can quote your files. AIVV never deletes them, and they stay when you remove AIVV. To delete everything, delete the folders above, `~/.aivv` and any `.aivv` folder in your projects.
