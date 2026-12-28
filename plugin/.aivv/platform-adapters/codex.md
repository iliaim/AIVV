# OpenAI Codex adapter

**Tested:** Codex CLI 0.166.0 with AIVV 0.3.0 (2026-11-06): separate reviewers and investigators, native questions in the desktop app, and saving, validating and reopening a review, also after a restart. A complete fix has not been tested. Codex CLI 0.180.0 (2026-12-28) was tested for installation only: it finds the five skills and both profiles.

**Runtime dependencies:** `git` and Node.js 22 or later. The viewer and parts of `/aivv-fix` also need Bash and `jq` 1.6 or later (`brew install jq`, `apt install jq`, `winget install jqlang.jq`).

## Installation

[INSTALL.md](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#codex) has the commands to install, update and remove AIVV.

- **Profiles:** a Codex plugin cannot contain agents. `scripts/install-codex.sh` and `scripts/install-codex.ps1` add the `aivv-reviewer` and `aivv-investigator` profiles. Without them there is no separate reviewer. In that case, point the user to the command in the guide that adds them.
- **Permissions:** both agents have the [sandbox and approvals of the parent session](https://developers.openai.com/codex/subagents). Their instructions forbid changes, but nothing enforces this. Codex 0.149 and later ignore `sandbox_mode = "read-only"` in the profiles.
- **Data folder:** AIVV's records are outside the project, so the sandbox blocks writing them until the user approves the command. Once AIVV has created the folders, the user can list them in `writable_roots`.
- **No hook:** the command check in `hooks/hooks.json` knows only Claude Code's agents, so the Codex plugin does not use it.

## Progress

Use `update_plan` when the session exposes it; it may be disabled. Each call
sends the whole plan, so follow `.aivv/session-continuity.md`: write a merged
plan only when every existing step can be reproduced exactly, and otherwise
give short text updates at phase changes.

## Native question formatting

A human visual check in Codex desktop on 2026-11-06 confirmed that a native
question displayed a bold Markdown heading and Unicode
bullets on separate lines, with all text and controls readable. The specimen
contained blank lines, four labeled lines (Goal, Materials, Excludes, Method), native choices
and custom input. This is human-observed rendering, not automated inspection of
Codex. It does not establish support for tables, nested lists, every Markdown
construct, other window sizes, or other Codex clients.

Use this verified desktop capability through the canonical
[scope-question presentation guidance](../../skills/aivv/references/scope-confirmation.md#1-ordering-and-required-proposal).
Other Codex surfaces retain that procedure's fallback unless their formatting
support is known.

## Native model and reasoning labels

Before proposing a native review method, inspect the callable dispatch tool's
current model and reasoning-effort metadata. Use those values when describing
availability and constructing the dispatch; provider CLI settings are a separate
interface.

For the Codex native interface, the human label **extra-high** corresponds to
`xhigh`. `max` is a distinct effort value, not a substitute for extra-high.
The absence of the literal spelling `extra_high` does not mean `xhigh` is
unavailable. Preserve a requested supported value in both the proposal and the
dispatch arguments. If metadata is unavailable or the requested value is not
supported, state that limitation rather than inventing support, selecting the
highest-looking label, or silently changing the method. Apply the canonical
[scope-confirmation procedure](../../skills/aivv/references/scope-confirmation.md)
to any revised proposal.

## Report opening

When `post_review_html_open_mode == "open"`, keep the report link visible and best-effort open the report through the Codex Browser plugin when it can reach the target. Prefer an existing local-served report URL; use `file://<absolute-report-path>` only when Codex allows local-file navigation. If the Browser plugin is unavailable or blocks the URL, rerun the viewer command with `--open` so the script uses the OS opener. Browser-open failures are non-fatal and do not fail the workflow.
