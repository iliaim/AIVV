# Platform Adapter: Antigravity (AGY)

**Platform:** Google Antigravity (AGY)
**Status:** Native CLI review verified on `agy` 1.5.22. This does not cover the IDE, desktop app, SDK, or Gemini CLI.
**Runtime contract:** [.aivv/runtime-contract.md](../runtime-contract.md)
**Shell requirement:** Host shell via `run_command` (zsh/bash on macOS/Linux).
**Runtime dependencies:**
- **Required:** `git` and `node` on `PATH`. Resolve the installed runtime once per invocation through [runtime-root.md](../runtime-root.md), then invoke its `tools/storage-paths.mjs` helper for the bound target's external state/calibration paths. Use the shared storage read/write commands for active records; host-native file tools inspect source and explicit historical inputs. Python is not required.
- **Viewer:** Bash and `jq` (1.6+) are required. In `/aivv-fix` Step 6 only, the warnings-count check is optional and falls back to `heading_count >= 3` without `jq`.
- **Action Inbox:** uses the same required Node runtime for its short-lived loopback server and exclusive claim helper; opening the Inbox remains optional.

This document maps AIVV's shared workflow concepts to Antigravity's native tool names, subagent-dispatch semantics, capability boundaries, and portable plugin installation flow. Shared methodology, state formats, schemas, and provider adapters remain in their existing AIVV locations.

## Verified workflow and limits

An installed `/aivv` run on a disposable macOS checkout dispatched two native
`research` conversations. Both independently reported the planted finding, the
host confirmed handle cleanup, and a fresh viewer process reopened the result.
The source was unchanged. The baseline run saved a log that failed AIVV's strict
validator; the new publisher validates before saving. The run did not test
enforced denial of child writes or network calls.

A fresh sandboxed `/aivv-fix --dry-run` passed package preflight, then stopped on
`EPERM` resolving the external store under `~/Library/Application Support/AIVV`.
A separate fresh sandboxed run with the exact saved review ID and target selected
a different namespace and returned `REVIEW_NOT_FOUND` without falling back to
conversation. Git observations can differ across sessions. An operator-assisted
run with the original invocation context reached the Step 4.3 plan halt and
closed its consumed investigator handle. The fixture and durable store bytes
were unchanged, but the storage reads took a transient lock and the invocation
used private scratch. This is not evidence of a supported fresh-session fix
handoff or a zero-filesystem-write route.

### Fresh-session command gate

Before printing a manual viewer or fix command, require independent evidence
that the proposed command's normal fresh-session routing, under the intended
host permissions, selects the same target and `instance_key` and can read the
exact saved review through the supported store path. Do not run remediation
just to establish that proof. For a fix, also require that it preserves policy
lookup provenance; never carry over write approval.
A saved review, matching target path, or successful read using the original
context in the current session is not that evidence.

If the bound context has `identity.reliable` other than `true`, is only usable
in the current invocation, or any required proof is missing, withhold the
command. Report the saved review ID and the blocker; an already generated
report path can still be shown. Do not offer an internal context handle or
`target.json` as a supported portable handoff. Report storage denials as
blockers; do not switch stores, escalate, or claim the handoff completed.
Reverse chaining on this host uses manual resume.

---

## Tool name mapping

AIVV workflows refer to abstract actions; Antigravity implements them via these native tools.

| Abstract action in AIVV prose | Antigravity tool | Notes |
|---|---|---|
| Read a file | `read_file` | Reads text, images, and other supported media by absolute path. |
| Modify an existing file | `edit_file` | Targeted contiguous replacement; follow AIVV write-intent and pre-write validation gates. |
| Create a new file | `write_file` | Creates or overwrites files; follow AIVV write-intent and pre-write validation gates. |
| Run a shell command | `run_command` | Runs in a fresh shell session per call (cwd and exported env vars do not persist across calls; pass pinned `AIVV_ROOT` explicitly on every call). |
| Search file contents / find files | `run_command` (`rg`, `grep`, `find`) | Scope searches to the confirmed `AIVV_ROOT` or user-authorized target. |
| Search the web | `search_web` | Read-only web search when authorized by the task. |
| Ask the user a structured question | `ask_question` | Multiple-choice prompts for scope/method confirmation; plain text for trivial yes/no questions. |
| Track task progress during a workflow | `update_steps` | Replaces the full ordered step list (up to 12 items) each call. Follow [session-continuity.md](../session-continuity.md): merge with existing steps when possible, or use short text phase updates if existing items cannot be reproduced. Pair with `update_focus` for finer-grained phase activity. |
| Spawn a cold reviewer | `invoke_subagent` with `TypeName: "research"` | Use separate conversations and an explicit read-only evidence packet for reviewers, investigators, challengers, and verifiers. |
| Spawn a write-capable subagent (if ever needed) | `invoke_subagent` with `TypeName: "self"` | Inherits parent tools/capabilities in a separate conversation context. Not used for read-only review/investigation/verification roles. |
| Communicate with a running/paused subagent | `send_message` | Sends a follow-up message by `conversationId`. Used only for targeted follow-up; never to leak peer outputs across reviewers. |
| List or terminate subagents | `manage_subagents` | `Action: "list"` inspects direct subagents; `Action: "kill"` with `ConversationIds: [...]` closes consumed AIVV-owned handles. |

---

## Subagent dispatch and reactive wakeup lifecycle

For `/aivv` native solo, execute the [Case A prepared review procedure](../../skills/aivv/references/review-log-schema.md#native-solo-review-case-a)
before invoking a reviewer and retain its original digest for parse and stage.
On wakeup, use the owned `send_message` body, publish the staged review, then
close that handle. If the run halts, close it without claiming a save.

Antigravity's `invoke_subagent` tool launches each subagent in a fresh, isolated conversation context without parent conversation history:

| Abstract AIVV role | Antigravity `invoke_subagent` parameters | Role instructions |
|---|---|---|
| Reviewer (`/aivv`, Cases A/B) | `TypeName: "research"`, `Role: "AIVV Reviewer (<label>)"` | Prompt instructs subagent to read `$AIVV_ROOT/.aivv/prompts/reviewer-role.md` and its assigned lens/methodology references from `$AIVV_ROOT`. |
| Investigator (`/aivv-fix`, Step 3) | `TypeName: "research"`, `Role: "AIVV Investigator (<batch_id>)"` | Prompt instructs subagent to read `$AIVV_ROOT/.aivv/prompts/investigator-role.md` and schema references from `$AIVV_ROOT`. |
| Fix-plan challenger (`/aivv-fix`, Step 4.5) | `TypeName: "research"`, `Role: "AIVV Fix Challenger (<batch_id>)"` | Prompt instructs subagent to read `$AIVV_ROOT/.aivv/prompts/fix-challenger-role.md` from `$AIVV_ROOT`. |
| Verifier (`/aivv-fix`, Step 6) | `TypeName: "research"`, `Role: "AIVV Verifier (cycle <N>)"` | Prompt instructs subagent to read `$AIVV_ROOT/.aivv/prompts/verifier-role.md` from `$AIVV_ROOT`. |

**Dispatch semantics:**
- **Parallel dispatch:** emit multiple `invoke_subagent` calls in a single assistant turn (e.g., all `N` reviewers for Case B, or up to 3 independent investigator batches). Each subagent gets its own isolated conversation and cannot see peer outputs.
- **Sequential dispatch:** launch one `invoke_subagent` call at a time for batches containing `CRITICAL` findings.
- **Reactive wakeup (no polling):** `invoke_subagent` returns a `conversationId` immediately and runs asynchronously. Do **not** poll in a loop or run shell `sleep` commands; end the turn with no further tool calls and Antigravity automatically wakes the orchestrator as each subagent sends its result via `send_message`. Wait until all dispatched subagents in the round have reported before synthesis or reconciliation.
- **Model selection:** omit `Model` (defaults to `"inherit"`) unless the user explicitly requested a different model tier.
- **Handle tracking and cleanup:** record each returned `conversationId` in the AIVV handle table with `output_consumed: false`. Mark it consumed once integrated. For `/aivv`, close consumed handles after the Step 7.5 publication attempt, including on halt; a failed publication is not a save and must not open the viewer or chain to a fix. Use `manage_subagents(Action: "kill", ConversationIds: [...])` only on owned handles. Never use `Action: "kill_all"` if non-AIVV subagents may be active. Cleanup failures are warnings and do not discard consumed output.

---

## Read-only enforcement and unused Claude Code assets

Use the built-in `research` role and explicitly forbid edits and out-of-scope tools. Treat write enforcement as partial for AIVV's capability rules: apply the shared workspace-drift checks and do not claim an independently tested denial boundary. An unchanged checkout is evidence of observed behavior, not proof of enforced permissions.

- **`agents/reviewer.md`, `agents/investigator.md`, and `hooks/hooks.json` are Claude Code-specific and unused by Antigravity.** On `agy` 1.5.22 the validator exited nonzero with two frontmatter errors (Claude Code's comma-separated `tools:` string) and a warning about the nested hooks path. The enabled plugin listed all five canonical skills, but this is not a clean validator pass.
- **Visibility note (`methodology`):** Like Hermes Agent, Antigravity loads all `skills/*/SKILL.md` directories in the plugin, so `methodology` appears in the skill list alongside `aivv`, `aivv-fix`, `aivv-view`, and `aivv-calibrate`. `methodology` remains shared support material and is not a standalone workflow.

---

## Runtime root and reference loading

Antigravity installs the plugin directory under `~/.gemini/config/plugins/aivv/` (preserving the `plugin/` tree layout: `skills/<name>/SKILL.md`, `.aivv/`, and `tools/`). Each skill's absolute `SKILL.md` path is provided in the session's Available Skills list.

Before any operational route reads state, extracts context, asks a scope question, or dispatches a subagent, derive the loaded skill directory from the active skill's `SKILL.md` path and run preflight once via `run_command`:

```bash
node "$(cd -P "<skill_dir>/../.." && pwd)/.aivv/runtime-root.mjs" --preflight aivv "<skill_dir>"
```

`cd -P` resolves symlinks before going two levels up, so a skill reached through a linked skills folder finds the installation it physically belongs to; `node` would resolve an unresolved `<skill_dir>/../..` path without following the link.

Use the matching route profile (`aivv`, `aivv-fix`, `aivv-view`, or `aivv-calibrate`). Capture the printed absolute path as `AIVV_ROOT` and pass it explicitly in every subsequent `run_command` call (because each `run_command` runs in a fresh shell session and does not inherit exported variables from prior calls). If preflight prints `AIVV_INSTALLATION_INCOMPLETE`, surface that single diagnostic and stop.

---

## Capability flags

Declared against the canonical vocabulary in [runtime-contract.md](../runtime-contract.md):

| Runtime-contract capability | Status | Notes |
|---|---|---|
| `can_resolve_skill_assets` | `available` | Antigravity provides exact absolute `SKILL.md` paths; `runtime-root.mjs --preflight` resolves and pins `AIVV_ROOT`. |
| `can_spawn_cold_agents` | `available` | `invoke_subagent` with `TypeName: "research"` starts a fresh subagent with no parent conversation history. |
| `can_isolate_reviewer_context` | `available` | Each `research` subagent receives only the explicit prompt/evidence packet passed to `invoke_subagent`. |
| `can_hide_peer_outputs_until_synthesis` | `available` | Parallel `research` subagents have separate conversations and only message the parent orchestrator. |
| `can_parallelize_agents` | `available` | Multiple `invoke_subagent` calls in one turn execute concurrently with reactive wakeup on completion. |
| `can_read_conversation_history` | `available` | Active orchestrator has access to the current conversation context; mark any unavailable/compacted fields explicitly. |
| `can_read_tool_history` | `available` | Active orchestrator sees files read/edited/commands run in the current session. |
| `can_enforce_readonly` | `partial` | Use `research` and the shared drift checks. The native smoke test did not exercise write or network denials. |
| `can_write_project_state` | `conditional` | Use `storage-paths.mjs` through `run_command`; stop on storage denial. A file written by the baseline run was not necessarily schema-valid. |
| `can_invoke_peer_skill` | `partial` | No programmatic `Skill` tool. Forward commands require the [fresh-session command gate](#fresh-session-command-gate); reverse chaining uses the existing manual-resume route. |
| `can_emit_runtime_probe_scaffolds` | `available` | Orchestrator can write reviewable Playwright probe scaffolds via `write_file` / Node helpers. |
| `can_ingest_runtime_results` | `available` | Orchestrator can run `node "$AIVV_ROOT/tools/runtime-evidence.mjs" ingest` via `run_command`. |
| `can_invoke_playwright_mcp` | `conditional` | Optional; available only if a browser/Playwright/Chrome DevTools MCP server is configured in the user's Antigravity session. |
| `can_persist_screenshot_artifacts` | `available` | Orchestrator can write PNG artifacts via `run_command` / `write_file` under `<target>/.aivv/visual-baselines/` without silent overwrite. |
| `can_receive_remediation_request` | `available` | Orchestrator can run `node "$AIVV_ROOT/tools/aivv-action-inbox.mjs" claim ...` via `run_command` and continue through `/aivv-fix`. |

---

## Installation and validation

Install the portable plugin package into Antigravity from a local checkout of AIVV:

```bash
git clone --branch main https://github.com/iliaim/AIVV.git AIVV
agy plugin validate ./AIVV/plugin --json
agy plugin install ./AIVV/plugin
agy plugin enable aivv
agy plugin list
```

See [INSTALL.md](https://github.com/iliaim/AIVV/blob/main/INSTALL.md) for update and uninstall steps. After installation, start a new Antigravity session (or reload plugins) and start with `/aivv`.

---

## Session persistence and host access

Resolve storage through `node "$AIVV_ROOT/tools/storage-paths.mjs" resolve` using the pinned `AIVV_ROOT`; never construct state paths from the consuming project's working directory. Legacy `.aivv/state/`, `.aivv/calibration/`, and `.claude/sessions/` histories remain read-only unless explicitly imported per [state-maintenance.md](../state-maintenance.md).
