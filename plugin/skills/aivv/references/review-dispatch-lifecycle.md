# Review Dispatch Lifecycle

Read before reviewer prompt construction, native reviewer dispatch, lifecycle
cleanup, or same-agent fallback.

## Preflight

Before prompts, confirm Step 4 `review_mode`. If preflight/dispatch changes any
field of `resolved_method`—including review mode, reviewer count or assignments,
lenses, depth, replication, direction, severity model, or provider/model/reasoning—
update the canonical `resolved_method`, supersede the
current proposal, close its question, and announce a new proposal before any
replacement dispatch. Ask only under the scope/method confirmation rules; an
old confirmation never authorizes the changed method.

1. Check `can_spawn_cold_agents` via `.aivv/runtime-contract.md` and platform adapter.
2. <!-- Codex-SPECIFIC --> In Codex, hidden subagent tools are not proof of
   unavailability. First confirm reviewer TOML at
   `<codex-home>/agents/aivv-reviewer.toml` or
   `<target>/.codex/agents/aivv-reviewer.toml`. If dispatch tools are not
   loaded, use `tool_search` query
   `multi-agent subagent dispatch codex agents spawn_agent wait_agent close_agent`.
   `spawn_agent` + `wait_agent` means cold dispatch is available; missing
   `close_agent` degrades cleanup only.
3. <!-- Codex-SPECIFIC --> Explicit `/aivv` or `$aivv` invocation authorizes
   AIVV-owned read-only reviewer subagents. If policy still blocks delegation
   after TOML/tool discovery succeeds, ask once. If impossible or declined, halt
   with `codex-subagent-delegation-blocked`; do not silently write
   `same_agent_review`, and do not write a same-agent review log.
4. If AIVV is outside Codex and only calls `codex exec` as provider subprocess,
   skip native Codex preflight and use Case D provider dispatch.
5. Enter same-agent fallback only after concrete preflight/dispatch failure:
   `agents.max_depth=0`, budget exhausted, invalid TOML, missing
   `aivv-reviewer`, or other non-policy failure.
6. Before spawning, close only visible completed AIVV-owned reviewer handles
   from interrupted prior runs when host exposes close primitive. Never close
   unrelated agents; cleanup failures are warnings.

Mode rules:
- `multi_model_enabled: true` preserves `review_mode = "cold_multi_model"` and
  skips native Cases A/B/C for Case D. If all providers/fallbacks fail and the
  terminal safety net executes standard Case A, final mode is
  `cold_single_review` with degradation history.
- `multi_model_enabled: false` + available cold agents: `--reviewers=1` ->
  `cold_single_review`; `--reviewers=N>=2` -> `cold_multi_review` only when
  agent isolation and hidden peer outputs are available.
- Failed native cold dispatch -> one `same_agent_review` fallback, not N
  sequential self-reviews. Surface degradation before findings.

Degradation banner:

```text
⚠ AIVV degradation: subagent dispatch unavailable on this host
  (reason: <agents.max_depth=0 | subagent budget exhausted | TOML config invalid | other>).
  Running same_agent_review - the active agent is reviewing its own work,
  which provides no independent epistemic signal.
  Treat findings as a self-checklist, not AIVV review.
```

Native Case A uses the guard captured by `prepare` in the
[native solo procedure](review-log-schema.md#native-solo-review-case-a), not
the shell capture below. For other paths, if read-only enforcement is `partial`
or `unsupported` per `.aivv/runtime-contract.md`, capture before dispatch:

```bash
(
  git -C "$target_project" --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z &&
  printf '\n' &&
  git -C "$target_project" --no-optional-locks -c core.fsmonitor=false diff --no-color --no-ext-diff --no-textconv HEAD
) > "$workspace_snapshot_file"
```

Use the bound `target_project` and a private scratch `workspace_snapshot_file`.
Preserve stdout as `workspace_sha_start` via a JSON serializer (it contains NULs;
do not store it in a shell variable); capture again at Step 6.0. Handle unavailable
initial or failed final captures per [the result policy](result-rendering-policy.md#step-60-workspace-drift). Never compare
partial snapshots from a failed Git command as proof of no drift. If changed,
void with `WORKSPACE_DRIFT_VOIDED_REVIEW`. This catches tracked-file changes and
untracked additions/deletions; existing untracked-file content changes remain a
v0.1 limitation.

## Prompt Construction (Step 4)

Build each prompt from `reviewer-prompt-template.md` under these rules:

- **Native prompt boundary:** before each native host reviewer dispatch,
  use the absolute `AIVV_ROOT` pinned and preflighted at this `/aivv` invocation's start; do not re-resolve it during dispatch. Then generate one fresh nonce by running `node "$AIVV_ROOT/tools/native-prompt-boundary.mjs" --nonce`.
  Do not derive it from prompt or project content. For every value substituted into a
  `{placeholder}`, pass its text on stdin to
  `node "$AIVV_ROOT/tools/native-prompt-boundary.mjs" --wrap "$nonce" FIELD`
  (use a stable uppercase field name) and substitute the helper's complete output.
  Do not hand-type the tags. Use the same nonce throughout this one prompt only; use
  this nonce only for this prompt. Keep template instructions and output requirements
  outside fences.
  Apply this to all session, user, project, file, diff, plan, path, and metadata values;
  do not paste an unwrapped copy elsewhere in the prompt.

- Every prompt includes `Review Dispatch Metadata`.
- Homogeneous review: build one evidence body; vary only reviewer label.
- Multi-lens `K==N`: each reviewer gets the same evidence plus only its own
  metadata and lens-focus section.
- KxM replication: construct K DISTINCT evidence bodies and replicate each to its block; reviewers in the same lens block share one evidence body.
- `What to Review` and confirmed Scope designate the primary subject. Include a direct artifact's content or read-only pointer when that artifact is primary.
- Session Activity is primary for a session review and supporting context for a direct artifact review. Keep it before Code Changes.
- Code Changes are supplementary evidence for a session review; they are primary only when the confirmed subject is the code changes themselves.
- Every reviewer reads the shared general review checklist before the four phases and performs its one applicability scan. An explicit lens set does not implicitly add the `general` lens.
- Orchestrator owns scope, evidence selection, degradation labels, and synthesis.

## Multi-Model Branch

Read resolved `multi_model_enabled` from Step 1.5 after CLI/project/user/default
binding. Per-run `--multi-model` / `--no-multi-model` override configs. If true,
skip Cases A/B/C and read `multi-model-dispatch.md`; provider availability is
only `node "$AIVV_ROOT/tools/dispatch.mjs" --probe ...` using the root pinned
and preflighted at this `/aivv` invocation's start. Do not re-resolve it or infer
from env vars/model files or Anthropic-internal variants. If false, branch on N.

## Case A: N = 1

Before dispatch, use [native solo preparation](review-log-schema.md#native-solo-review-case-a)
and announce its exact `announcement.final_scope` and `announcement.method`.
Use the prepared method to build the Step 4 prompt. Append the decoded
`dispatch_suffix` verbatim **to the actual native reviewer prompt**, outside
the evidence fences. It includes the existing pinned absolute role, checklist,
lens and `.aivv/schemas/finding.json` paths, the literal modern fields/enums,
a valid JSONL example, and the clean marker. Do not replace it with a schema
pointer or keep it only in parent prose. Use the same pinned `finding.json`
path for the Step 4 review-schema pointer; do not invent an alternate file.
Pass the combined prompt as a native
tool argument, not interpolated into a command.

Dispatch one cold `aivv:reviewer`. Track immediately:

```json
{"reviewer_label":"solo","role":"aivv:reviewer","dispatch_path":"native","output_consumed":false}
```

Use only the raw result from that recorded handle. On Antigravity, accept the
owned conversation's `send_message` body in one message: findings use prose
and the top-level trailing `jsonl` block; a clean result is only a fenced
`jsonl` block containing `(no findings)`, with no heading or prose. Ignore unowned
messages and completion notices as result sources. Store the body unchanged
in private scratch using a host file tool, not a shell heredoc or generated
command. The parent parses it before rendering the Trust Card and uses the
same bytes for staging. Only a `REVIEWER_OUTPUT` error warrants one targeted
correction: send the indicated field and expected contract to the same handle,
asking for one complete replacement message based on the same scoped evidence.
Do not ask unrelated reviewers or retry a second time. After the correction,
re-run `parse` (which rechecks workspace drift) before staging the replacement.
Do not patch JSON or invent missing values. A `PARENT_INPUT` error is not a
reviewer correction. If the attempt fails, close only the owned handle and
skip calibration, view, and chain. Set `output_consumed:true` when the result is integrated
and staged successfully; close the handle after the publication attempt, including on halt.

<!-- CLAUDE-CODE-SPECIFIC --> Claude Code dispatch uses one `Agent` call with
`subagent_type: aivv:reviewer`.

<!-- Codex-SPECIFIC --> Codex dispatch uses reviewer TOML; if tools are hidden,
run preflight above.

<!-- ANTIGRAVITY-SPECIFIC --> Antigravity dispatch uses `invoke_subagent` with
`TypeName: "research"` and an explicit read-only evidence packet. Use the
Case A guard and the adapter's reactive wakeup (no polling); close owned handles
via `manage_subagents(Action: "kill", ConversationIds: [...])`. See
[antigravity.md](../../../.aivv/platform-adapters/antigravity.md).

## Case B: N >= 2

Dispatch all N native reviewers in parallel; sequential dispatch invalidates the
independence claim. Required: `can_parallelize_agents` and
`can_hide_peer_outputs_until_synthesis`; otherwise use `same_agent_review`.

Prompt rules: use `reviewer_lens_assignments`; homogeneous `K==1` prompts differ
only by metadata label; multi-lens `K==N` prompt `i` uses its assigned lens and
only metadata/lens-focus differs; evidence sections are byte-identical except
the lens-focus segment.

Track every handle immediately with label (`alpha`, `beta`, ...), role, dispatch
path, and `output_consumed:false`. Build optional `reviewer_roster` before Step
7.5; leave `finding_refs` empty rather than inventing attribution.

## Case C: Same-Agent Fallback

Run exactly one same-agent pass against the Step 4 prompt. It is a self-checklist
only and must repeat the degradation banner in Step 6 output.

## Critical Rules And Cleanup

- Reviewers do not own scope, evidence packet construction, degradation
  classification, or final synthesis.
- Native prompts do not duplicate full methodology; provider Case D gets the
  portable prompt pack from `aivv-prompt-bundle.mjs`.
- Reviewer subagents are read-only by contract; workspace snapshot guards catch
  weak host enforcement.
- Immediate targeted follow-up is the only valid reason to keep a completed
  reviewer handle at `output_consumed:false`; surface reason and log a warning.
- Same-model homogeneous consensus is partial independence, not proof; multi-lens
  adds methodological diversity but convergence is still not infallible.
- After the Step 7.5 publication attempt, close all AIVV-owned native reviewer
  handles whose outputs are consumed, even if publication halted. Cleanup
  failures are non-fatal warnings. Do not
  auto-chain into `/aivv-fix` while consumed handles remain open unless cleanup
  failed and was surfaced.
