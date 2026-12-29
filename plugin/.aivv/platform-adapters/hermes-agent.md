# Hermes Agent

What is special about AIVV on [Hermes Agent](https://hermesagent.com/docs). **Experimental:** the parts were
tried one by one, but nobody has run a whole review or fix. See
[What Was Tested](#what-was-tested).

**Needs:** Git and Node.js 22 or later. The viewer and parts of `/aivv-fix` also need Bash and
`jq` 1.6 or later. The terminal of Hermes must run on the computer that has the clone of AIVV, not
in Docker or over SSH.

## Setup

1. Get AIVV:

   ```bash
   git clone --branch main https://github.com/iliaim/AIVV.git
   ```

2. Open the settings of Hermes with `hermes config edit`. Add the full path of `plugin/skills` in the
   clone:

   ```yaml
   skills:
     external_dirs:
       - /absolute/path/to/AIVV/plugin/skills
   ```

   Do not use `hermes config set` for this: version 0.19.0 stores the list as plain text and then
   finds no skills.

3. **Check:** this shows `aivv`, `aivv-calibrate`, `aivv-fix`, `aivv-view` and `methodology`. Then
   start a new session, open a project and run `/aivv`.

   ```bash
   hermes skills list --source local --enabled-only
   ```

With several profiles, add `-p <profile>` to both `hermes` commands. If AIVV's old plugin for Hermes is
still there, turn it off: `hermes plugins disable aivv`.

**Update:** run `git pull` in the clone, then start a new session. **Remove:** delete the path from
the settings.

Hermes uses the clone itself, not a copy, and can change it. `skills.write_approval` covers only its
own skill editor. If you want to be sure, make the clone read-only for Hermes.

## Files and Commands

- Hermes replaces `${HERMES_SKILL_DIR}` by the folder of the skill, but only in a `SKILL.md` and only
  while `skills.template_vars` is on, as it is by default. It is no shell variable. If you still see it
  with the dollar sign, stop with `AIVV_INSTALLATION_INCOMPLETE`.
- `skill_view` opens the pages in the folder of one skill. It refuses paths with `..`, so open AIVV's
  other pages with `read_file` and their full path.
- `terminal` keeps the folder and exported variables from one command to the next, but no plain shell
  variables. So put the line that the first step of a run printed (`AIVV_ROOT=…`) in front of
  every command.
- A skill of the same name in the project or in `~/.hermes/skills` hides the one of AIVV.
- `/methodology` shows up as a command, but it is only a support page of `/aivv`.

## Other Agents

Start them with `delegate_task`. Give the text of AIVV's pages as `goal`, and add this
sentence, because Hermes asks every agent for a short summary:

```text
Your final answer must be exactly what this task asks for, not a summary.
```

- They do not see the conversation. Newer versions give them the instruction files of the project, such
  as `AGENTS.md`.
- Several work at the same time in one call with `tasks`: three in 0.19.0, more in newer versions.
- Do not wait or ask. End your turn: the answer comes back as a new message. If that message says
  `[SUMMARY TRUNCATED]`, it names a file with the whole answer. Use that file.
- Newer versions can ask an agent again with `action: "continue"`. In 0.19.0, an agent that has answered
  is gone.
- They have tools that write. Only their instructions forbid it. AIVV compares the project before and
  after a review and reports what changed. Never tell the user that a reviewer could not have
  changed anything.

## Progress and Questions

`todo_list` (`todo` in 0.19.0) with `merge: true` changes the steps that you name and keeps the others.
Follow [session-continuity.md](../session-continuity.md). `clarify` asks the user a question with up
to four choices.

## What Is Not Available or Not Known

The names are explained in [runtime-contract.md](../runtime-contract.md#what-a-host-can-do). The others are `available`.

| Name | Status | Why |
|---|---|---|
| `can_enforce_readonly` | `unsupported` | See [Other Agents](#other-agents). |
| `can_invoke_peer_skill` | `unverified` | `skill_view` can load `aivv-fix`, and you could go on with it yourself. Until somebody has tried that, let the user start `/aivv-fix`. |
| `can_emit_runtime_probe_scaffolds`, `can_ingest_runtime_results`, `can_invoke_playwright_mcp`, `can_persist_screenshot_artifacts`, `can_receive_remediation_request` | `unverified` | Nobody has tried them. |

## What Was Tested

**Hermes Agent 0.19.0 on Linux, with this version of AIVV.** The program was the real one, but a script answered in place
of the model. The setup above, how skills and pages are opened, what another agent gets to see, the
task list, and saving a review work as this page says. What it says about newer versions comes from
their documentation.

Not tested: a review or fix with a real model, and Hermes on macOS and Windows.
