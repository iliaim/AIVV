# Installing AIVV

## Host support

| Host | What works |
| --- | --- |
| [Claude Code](#claude-code) | Reviews and fixes. |
| [Codex](#codex) | Reviews. The last test of a whole review was with AIVV 0.3.0 and Codex CLI 0.166.0. A whole fix has not been tested. The plugin needs one extra command, which adds the reviewers. |
| [Antigravity CLI](#antigravity-cli) | Reviews. The last test of a whole review was with an earlier version of AIVV and `agy` 1.5.22 on macOS. A whole fix has not been tested. |
| [Hermes Agent](plugin/.aivv/platform-adapters/hermes-agent.md#setup) | Experimental. The parts of a review work one by one, but nobody has run a whole review or fix. |

## Requirements

| For | You need |
| --- | --- |
| Everything | Git and Node.js 22 or later |
| HTML reports, `/aivv-view` and parts of `/aivv-fix` | Bash (Git for Windows includes it) and jq 1.6 or later |
| `/aivv-view --tui` | fzf 0.21 or later |
| Browser tests with `/aivv --runtime` | Playwright in the project, as `@playwright/test` |
| Updating GitHub issues | The `gh` command, signed in |

## Claude Code

**Install:** run this in a Claude Code session, then restart Claude Code.

```text
/plugin marketplace add iliaim/AIVV
/plugin install aivv@aivv
```

**Check:** `/plugin list` shows AIVV as enabled. Open a project and run `/aivv README.md`, or name another file. AIVV says what it will review, then starts.

**Update:** run this in a terminal, then restart Claude Code.

```bash
claude plugin update aivv@aivv
```

**Remove:** run `/plugin uninstall aivv` and then `/plugin marketplace remove aivv` in a session.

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

**Check:** `codex plugin list` shows `aivv@aivv` as installed and enabled. Open a project and ask: `Review README.md with AIVV.` You can name another file. AIVV says what it will review, then starts.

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

- Reviewers have the same permissions as your session. They are told not to change files, but nothing stops them. To be sure, start Codex with `codex --sandbox read-only`: then nothing changes without your approval. AIVV needs it too, each time that it saves something.
- Codex's sandbox does not let AIVV write to its data folders, because they are outside your project. Approve the command when Codex asks, or [open the folders once](#when-a-sandbox-blocks-aivv).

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

**Check:** `agy plugin list` shows AIVV. Start a new session in a project and run `/aivv README.md`, or name another file. AIVV says what it will review, then starts.

**Update:** run this in a terminal, then start a new session.

```bash
git -C AIVV pull
agy plugin uninstall aivv
agy plugin install ./AIVV/plugin
agy plugin enable aivv
```

**Remove:** run `agy plugin uninstall aivv`.

Antigravity's sandbox hides AIVV's folders, so AIVV cannot save a review or find an earlier one. [Open the folders once](#when-a-sandbox-blocks-aivv). What was tested is in the [adapter](plugin/.aivv/platform-adapters/antigravity.md#tested-behavior-and-limits).

## Your data

AIVV collects no usage data. This leaves your computer:

| What | Where it goes | When |
| --- | --- | --- |
| Files, changes and a summary of the session | The model provider that your agent already uses | Every review and fix |
| Search terms and page addresses | Web search and the pages it opens | When a reviewer checks a fact online |
| The file under review with its name, or for a session all changes and all new files, and a summary of the session | The other providers that you configured: Anthropic, Google or OpenAI | Only with `--multi-model` or the `multi_model_enabled` setting |
| Issue titles and text | GitHub | Only when you let AIVV update issues |

Reviewers can open any file in the project, not only the ones under review. Multi-model reviews refuse files such as `.env` and private keys, and mask values that look like secrets. They can miss some.

This stays on your computer, in the same place for all hosts:

| What | macOS | Linux | Windows |
| --- | --- | --- | --- |
| Reviews, fix records and calibration | `~/Library/Application Support/AIVV` | `~/.local/state/aivv` | `%LOCALAPPDATA%\AIVV` |
| HTML reports | `~/Library/Caches/AIVV` | `~/.cache/aivv` | `%LOCALAPPDATA%\AIVV\cache` |
| Settings | `~/.aivv/config.json` | `~/.aivv/config.json` | `~/.aivv/config.json` |

On Linux, AIVV follows `XDG_STATE_HOME` and `XDG_CACHE_HOME`. In a project, it writes to an `.aivv` folder only if you ask for project settings (`--setup --project`, or `--config-set` and `--config-init` without `--user`) or for test files (`--runtime`).

Records can quote your files. AIVV never deletes them, and they stay when you remove AIVV. To delete everything, delete the folders above, `~/.aivv`, any `.aivv` folder in your projects, and the `aivv.*` folders in your temporary folder (`$TMPDIR` or `/tmp`), where each run leaves its working files.

### When a sandbox blocks AIVV

Some agents run commands in a sandbox that cannot write outside your project, or cannot even see what is there. Codex and Antigravity do this by default, Claude Code only if you turned its sandbox on. AIVV then says which folder it cannot write to. You can approve its commands each time, or open its folders once:

1. Create the folders. Otherwise the next step has no effect.

   On macOS:

   ```bash
   mkdir -p -m 700 ~/Library/"Application Support"/AIVV ~/Library/Caches/AIVV ~/.aivv
   ```

   On Linux:

   ```bash
   mkdir -p -m 700 ~/.local/state/aivv ~/.cache/aivv ~/.aivv
   ```

2. Add them to your agent's settings. The examples are for Linux. Then start a new session.

   - **Antigravity CLI**, in `~/.gemini/antigravity-cli/settings.json`, with full paths:

     ```json
     {
       "permissions": {
         "allow": [
           "write_file(/home/you/.local/state/aivv)",
           "write_file(/home/you/.cache/aivv)",
           "write_file(/home/you/.aivv)"
         ]
       }
     }
     ```

     If Node.js is in your home folder, for example from nvm, also add `read_file(<full path of its folder>)`.

   - **Codex**, in `~/.codex/config.toml`:

     ```toml
     [sandbox_workspace_write]
     writable_roots = ["~/.local/state/aivv", "~/.cache/aivv", "~/.aivv"]
     ```

   - **Claude Code**, in `~/.claude/settings.json`:

     ```json
     {
       "sandbox": {
         "filesystem": {
           "allowWrite": ["~/.local/state/aivv", "~/.cache/aivv", "~/.aivv"]
         }
       }
     }
     ```

These steps were tested on Linux with Antigravity CLI 1.6.4, Codex 0.180.0 and Claude Code 2.1.358.
