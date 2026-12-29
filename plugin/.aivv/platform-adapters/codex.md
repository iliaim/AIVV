# Codex

What is special about AIVV on OpenAI Codex.

**Needs:** Git and Node.js 22 or later. The viewer and parts of `/aivv-fix` also need Bash and
`jq` 1.6 or later (`brew install jq`, `apt install jq`, `winget install jqlang.jq`).

## Installation

[INSTALL.md](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#codex) has the commands to install, update and remove AIVV.

A Codex plugin cannot contain agents. So `scripts/install-codex.sh` or `scripts/install-codex.ps1`
adds two profiles, `aivv-reviewer` and `aivv-investigator`. Without them there is no separate
reviewer: point the user to the command in the guide that adds them. The hook in `hooks/` is only for
Claude Code.

## Commands and the Sandbox

Codex's sandbox lets a command write only in the project and in temporary folders. So AIVV cannot
save a review, and says `STORAGE_NOT_WRITABLE`. The user can approve the command each time, or
[open the folders once](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#when-a-sandbox-blocks-aivv). `/aivv-view --inbox` opens a page at an address on this computer, which the sandbox
refuses too: run that command with the user's approval.

## Other Agents

Start them with `spawn_agent`: `agent_type: "aivv-reviewer"` or `"aivv-investigator"`, and as
`message` the text that AIVV's pages give.

**If the tool has the option `fork_turns`, always set it to `"none"`.** Without it, Codex gives the
new agent this whole conversation, and its answer is not independent. If the tool has
`fork_context` instead, leave that out.

- **The tool is missing.** Look for it with `tool_search`: `spawn_agent wait_agent multi-agent`.
- **The profile is missing.** The description of `agent_type` lists the profiles. They are files:
  `aivv-reviewer.toml` and `aivv-investigator.toml` in `<codex-home>/agents/` or in
  `.codex/agents/` of the project.
- **Permission.** With `/aivv`, `$aivv`, `/aivv-fix` or `$aivv-fix`, the user has asked for these
  agents. If Codex still refuses, ask the user once. If that does not help, stop with
  `codex-subagent-delegation-blocked`: do not do their work yourself, and save nothing.
- **The answer.** `wait_agent` only says that something has arrived. The answer is the message
  `FINAL_ANSWER` of that agent. In older versions, `wait_agent` returns it.
- **Asking again.** `followup_task`, in older versions `send_input`.
- **How many.** Four agents can work at the same time, and this session is one of them. If Codex
  says `agent thread limit reached`, wait until one is done and then start the next.
- **Ending.** An agent that is done makes room by itself. If you have `close_agent`, close it.

They do not see the conversation, but Codex gives them the `AGENTS.md` files. They have the
[sandbox and approvals of this session](https://developers.openai.com/codex/subagents). So their instructions forbid changes, but nothing
enforces that: Codex 0.149 and later ignore `sandbox_mode = "read-only"` in the profiles. AIVV
compares the project before and after a review and reports what changed.

## Models and Reasoning Levels

Leave out `model` and `reasoning_effort`, unless the user asked for them. `list_agent_models`, or
else the description of `spawn_agent`, says what there is. "Extra high" is `xhigh`, and `max`
is another level. If the user wants something that is not there, say so and ask. Never
take another one silently.

## Questions

The desktop app shows a bold heading, blank lines and lines that begin with `•` as they are meant (a
person looked at it on 2026-11-06). Nobody has tried tables, nested lists or other Codex
programs, so use plain lines there.

## Progress

Use `update_plan` if the session has it. It sends the whole plan each time, so follow
[session-continuity.md](../session-continuity.md).

## Report opening

With `post_review_html_open_mode: "open"`, show the link to the report and also try to open it
with the Codex Browser plugin. Prefer an existing local-served report URL. Use
`file://<absolute path of the report>` only if Codex allows it. If the plugin is missing or refuses,
run the viewer command again with `--open`, which uses the OS opener. If nothing opens it, go on.

## What Was Tested

- **Codex 0.180.0 on Linux, with this version of AIVV.** The program was the real one, but a script answered in
  place of the model. What this page says about agents was seen there: how they are started, what
  they get to see, how the answer arrives, and the limit. Codex picks the form of these tools by the
  model: all its current models but one have `fork_turns`. Saving and reopening a review in the
  sandbox works once the folders are open.
- **Codex 0.166.0 with AIVV 0.3.0 (2026-11-06).** Separate reviewers and investigators, questions in the
  desktop app, and saving and reopening a review, also after a restart.

Not tested: a complete review or fix with this version and a real model.
