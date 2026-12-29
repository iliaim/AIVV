# Antigravity

What is special about AIVV on Google Antigravity. This is about its command-line program, `agy`.
Nobody has tried AIVV in the Antigravity app or in an IDE.

**Needs:** Git and Node.js 22 or later. The viewer and parts of `/aivv-fix` also need Bash and
`jq` 1.6 or later.

## Installation

[INSTALL.md](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#antigravity-cli) has the commands to install, update and remove AIVV. `agy` copies the
plugin to `~/.gemini/config/plugins/aivv/`.

- The list of skills also shows `methodology`. It is a support page of `/aivv`, not a command.
- `agents/` and `hooks/` are for Claude Code. Because of them, `agy plugin validate` ends with two
  errors about `tools:` and a warning about the path of the hook (1.5.22). The skills work
  all the same. Look into any other message.

## Commands and the Sandbox

Each `run_command` starts a new shell. So put the line that the first step of a run printed
(`AIVV_ROOT=…`) in front of every command.

Antigravity can run commands in a [sandbox](https://antigravity.google/docs/sandbox). It hides every folder that the user has not opened,
so AIVV cannot save a review or find an earlier one. It then says `STORAGE_NOT_WRITABLE`. The user
can [open the folders once](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#when-a-sandbox-blocks-aivv), or approve the command outside the sandbox each time.

- Settings in `~/.aivv/config.json` are hidden too, and look as if there were none. If
  `ls -A ~` shows hardly anything, tell the user that their settings cannot be read, and do
  not treat the run as their first.
- `node: command not found` has the same cause if Node.js is in the home folder, for example from nvm.

## Other Agents

Start them with `invoke_subagent`: `TypeName: "research"`, a `Role` such as
`AIVV Reviewer (alpha)`, and as `Prompt` the text that AIVV's pages give. Leave out `Model`,
unless the user asked for another one.

They do not see the conversation. Antigravity does give them `AGENTS.md` and `GEMINI.md` of the
project and `~/.gemini/GEMINI.md`.

- Several agents started in one turn work at the same time.
- Do not ask whether they are done. End your turn: the answer of each one arrives as a message, which
  says that the agent has gone idle and quotes its answer. Wait for all of them before you
  compare.
- Note the `conversationId` of each agent that you start. When you have used its answer, end it
  with `manage_subagents` (`Action: "kill"`). Never use `kill_all`, because it also ends agents of
  other work.

## Read-Only Agents

A `research` agent has no tool to write or edit files. It can run commands, and a command can
change a file. Only its instructions and the sandbox of this session stand against that. AIVV
compares the project before and after a review and reports what changed. Never tell the user that a
reviewer could not have changed anything.

## Progress

`update_steps` sends the whole list each time and holds at most 12 steps. Follow
[session-continuity.md](../session-continuity.md).

## What Is Not Fully Available

The names are explained in [runtime-contract.md](../runtime-contract.md#what-a-host-can-do). All others are `available`.

| Name | Status | Why |
|---|---|---|
| `can_enforce_readonly` | `partial` | See [Read-Only Agents](#read-only-agents). |
| `can_write_project_state` | `conditional` | The sandbox must let AIVV use its folders. |
| `can_invoke_peer_skill` | `partial` | No tool starts another skill. The user starts `/aivv-fix`. |
| `can_invoke_playwright_mcp` | `conditional` | Only if the user has set up an MCP server for a browser. |

## Tested Behavior and Limits

- **`agy` 1.6.4 on Linux, with this version of AIVV.** The program was the real one, but a script answered in place
  of the model. A review is saved in the sandbox once the folders are open, and a new session
  finds it. Without that, AIVV names the folder. What this page says about the tools and the
  instruction files of a `research` agent, and how its answer arrives, comes from this test too.
- **`agy` 1.5.22 on macOS, with an earlier version of AIVV.** `/aivv` ran two separate reviewers and saved the
  review, and the project was unchanged. In the sandbox, `/aivv-fix --dry-run` stopped with
  `EPERM`, and another session did not find the saved review. Those folders had not been opened.

Not tested: a complete review or fix with this version and a real model, the sandbox on macOS
and Windows, and a complete fix in a new session.
