# Claude Code

What is special about AIVV on Claude Code.

**Needs:** Git and Node.js 22 or later. The viewer and parts of `/aivv-fix` also need Bash and
`jq` 1.6 or later (`brew install jq`, `apt install jq`, `winget install jqlang.jq`). On Windows,
Claude Code has a `Bash` tool only if Git for Windows is installed.

## Installation

[INSTALL.md](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#claude-code) has the commands to install, update and remove AIVV.

| Command | Skill |
|---|---|
| `/aivv` | `aivv:aivv` |
| `/aivv-fix` | `aivv:aivv-fix` |
| `/aivv-view` | `aivv:aivv-view` |
| `/aivv-calibrate` | `aivv:aivv-calibrate` |
| none, it is loaded into the reviewer | `aivv:methodology` |

`plugin/.claude-plugin/plugin.json` describes the plugin. `.claude-plugin/marketplace.json` at the
root of the repository lists it and holds its version. Do not add a `version` to
`plugin.json`: Claude Code would use that one and ignore the version in the marketplace.
`claude plugin validate plugin` checks the first file, and
`claude plugin validate .claude-plugin/marketplace.json` the second.

## Other Agents

Start them with the `Agent` tool (`Task` in older versions):

| Role | `subagent_type` |
|---|---|
| Reviewer, for every lens and any number of reviewers | `aivv:reviewer` |
| Investigator for `/aivv-fix` | `aivv:investigator` |

Without `aivv:` in front, Claude Code does not find them. They do not see the conversation.
Claude Code does give them the `CLAUDE.md` files of the project and of the user, and the state
of the Git repository when they start. To go from `/aivv` to `/aivv-fix`, use the `Skill` tool.

To ask an agent again, send it a message with `SendMessage` and the ID that came with its answer.
An answer marked as partial means that the agent used up its turns: ask it to finish.

## Progress

Use the progress tool that the session has. `TaskCreate` and `TaskUpdate` change one item at a
time. `TodoWrite` and the plan tool of the desktop app send the whole list each time, and the
plan tool limits its length and allows one item in progress. Follow
[session-continuity.md](../session-continuity.md).

## Read-Only Agents

Reviewers and investigators are told to change nothing, and three things back that up:

- They have no `Edit` and no `Write` tool.
- A hook of the plugin (`PreToolUse`) reads each `Bash` command as the shell will, and lets only
  one simple command from a short list pass. The agent files name the commands. Git needs fixed
  opening flags, so that the settings of a repository cannot start another program. `dig` and
  similar programs are refused, because a query can carry data out.
- AIVV compares the project before and after a review and reports what changed.

The list of tools in an agent file is not enough on its own: in a test with Claude Code
2.1.309, an agent with `tools: Bash(git log:*)` could run `pwd` when permission checks were off.

**The hook is not a sandbox.** It has two limits:

- Git has no switch for some programs that a repository can configure: filters, signature
  checks, diffs of submodules and a hook that runs after a change of the index. The top of
  `tools/investigator-bash-guard.mjs` lists them. Review a checkout that you do not trust in a
  container or a virtual machine.
- The hook runs with `node`. If Claude Code cannot find `node`, the hook fails and Claude Code
  runs the command unchecked.

## Reviewers of Other Providers

[multi-model-dispatch.md](../../skills/aivv/references/multi-model-dispatch.md) has the steps. On
Claude Code, a reviewer from Anthropic is a normal separate reviewer, started with the `Agent`
tool. `claude --print` inside a Claude Code session is not reliable: it can hang for minutes or
answer in the wrong form. So `dispatch.mjs` refuses it there, and `--probe` says that the `Agent`
tool is available.

`dispatch.mjs` takes `CLAUDECODE` or `CLAUDE_CODE_SESSION_ID` in the environment as the sign of a
session. If they are left over from another program, set `AIVV_FORCE_CLI_DISPATCH=1`.

## Records and Permissions

AIVV's records are [outside the project](../target-resolution.md), so saving them and running
AIVV's programs may need the user's permission. If something is denied, say what it was and for
which folder, so that the user can allow it in Claude Code's settings. Do not save the records
anywhere else.

If the user has turned on [Claude Code's sandbox](https://code.claude.com/docs/en/sandboxing), AIVV says `STORAGE_NOT_WRITABLE` when it wants to use its
folders. The user can [open them once](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#when-a-sandbox-blocks-aivv). This was tested with Claude Code 2.1.358 on Linux.
