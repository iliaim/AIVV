# AIVV Runtime Contract

**Status:** Provisional draft for cross-host support.
**Stability:** Provisional — fields, operation names, and capability flag enum values may change. Downstream consumers (third-party plugin authors, future host adapters) should expect breaking changes while the contract is provisional.
**Contract version:** 0.3.0 (external target-instance runtime storage; legacy originals remain read-only).
**Source of truth:** `.aivv/runtime-contract.md` (this file). Maintainer-only implementation notes are not part of this contract; shipped skills must not depend on unpublished documentation.

## Implementation pattern

Review and fix use host-native inspection and source editing plus the shipped
Node storage resolver/mutation helper. Resolve its installed location through
`.aivv/runtime-root.md`; a consuming project's `tools/` is never executable
runtime authority. Node is required for canonical storage resolution and writes.

- **File reads:** active records use shared storage `list`/`read` commands with cached context and completed import visibility; native reads inspect source files and explicit historical inputs.
- **State/calibration writes:** build candidates in private invocation scratch, validate them, then publish through the shared storage mutation helper under the target operation lock. No direct host writes to active state.
- **Source edits:** host write primitives retain existing write-intent and verification gates.
- **Shell/Git:** Git runs in the host's shell. For a review, `tools/stage-native-solo-review.mjs` compares the project files before and after.
- **Hashing:** `git hash-object --stdin --no-filters` computes existing SHA-1 finding fingerprints; storage identity is a distinct SHA-256 namespace.
- **Schema validation:** shipped schemas and pre-write validators remain authoritative; storage import is not schema or remediation authorization.

State formats remain compatible. Legacy host-specific session histories are read-only; import is explicit and copies/verifies originals rather than renaming them or writing migration markers. See state-maintenance.md.

Every AIVV package contains this file. The preflight in `.aivv/runtime-root.mjs` stops when it is missing.

---

## Capability Flags

These flags name what AIVV needs from a host. A host adapter lists them with one of the
words below when its host needs a remark. Without such a list, look at the tools you have.

| Status | Meaning |
|---|---|
| `available` | The host can do it. |
| `conditional` | It can after a check that the adapter describes, or under conditions that it names. |
| `partial` | It can, but one guarantee is missing. Apply the guard that the adapter names. |
| `degraded` | It can only in a weaker way that the user is told about. |
| `unsupported` | It cannot. |
| `unverified` | It may, but nobody has checked. |

| Flag | Meaning | Required for |
|---|---|---|
| `can_spawn_cold_agents` | Host can start reviewer/investigator instances without conversation history. | Cold review and independent investigation. |
| `can_isolate_reviewer_context` | Host can ensure reviewers receive only the explicit evidence packet. | AIVV reviewer independence. |
| `can_hide_peer_outputs_until_synthesis` | Host can prevent reviewers from seeing peer outputs before all reviews finish. | Consensus classification. |
| `can_parallelize_agents` | Host can run multiple reviewers before synthesis. | Speed only; isolation, not scheduling, carries the independence claim. |
| `can_read_conversation_history` | Host exposes enough conversation context for session-centric review. | Full session review. |
| `can_read_tool_history` | Host exposes files read/edited/searched during the session. | Accurate Files Touched extraction. |
| `can_enforce_readonly` | Host can technically restrict reviewer/investigator writes. | Strong read-only claim. |
| `can_write_project_state` | Compatibility capability name: host can create/update resolved external state/calibration through the shared helper; no consuming-project state writes. | Review logs, fix logs, calibration. |
| `can_invoke_peer_skill` | Host can invoke peer skill in either direction — `/aivv` → `/aivv-fix` forward chain at Step 8 AND `/aivv-fix` → `/aivv` reverse chain at Step 6.5. When `unsupported`, forward chain halts at Step 8; reverse chain halts at Step 6.5 with `capability_degradations: ["outer_loop_reverse_chain_unavailable"]` and a manual-resume banner. | Bidirectional cross-skill auto-chain. |
| `can_resolve_skill_assets` | Host has a reliable way to locate bundled AIVV files. | Lenses, schemas, scripts, prompt references. |
| `can_emit_runtime_probe_scaffolds` (B3+) | Host can write reviewable Playwright probe specs and a manifest under `<target>/.aivv/runtime-probes/<review-id>/`. | Default `--runtime`/`--emit-runtime-probes` path. AIVV prepares artifacts; the target project or user runs them. |
| `can_ingest_runtime_results` (B3+) | Host can read user-run Playwright JSON reporter output and update the matching review log. | `--ingest-runtime-results <path>` and `tools/runtime-evidence.mjs ingest`; validates review id, finding fingerprint, probe id, assertion polarity, retries/flakes, and timestamps before write. |
| `can_invoke_playwright_mcp` (host-adapter optional) | Host exposes Playwright MCP browser-driver tools (`mcp__playwright__browser_*`) for read-only runtime inspection. | Optional adapter only. Unsupported is not a failure; default B3 runtime evidence remains scaffold emit + user-run JSON ingest. |
| `can_persist_screenshot_artifacts` (host-adapter optional) | Host supports writing PNG screenshot files to `<target>/.aivv/visual-baselines/`. | Optional screenshot-baseline support for host adapters. Silent baseline overwrite remains forbidden. |
| `can_receive_remediation_request` (Action Inbox optional) | Host can claim a queued, local typed remediation request and continue through `/aivv-fix`'s normal gates. It does not mean the host can be woken or can execute browser-supplied commands. | Opt-in `/aivv-view --inbox` handoff. |

If a capability that a review needs is missing, stop or record a degradation. Never let the session review its own work and call that independent.

---

## Review Modes

| Mode | Who reviews | What it is worth |
|---|---|---|
| `cold_single_review` | One separate reviewer that cannot see the conversation. Needs `can_spawn_cold_agents` and `can_isolate_reviewer_context`. | One independent opinion. |
| `cold_multi_review` | Several of them, none of which sees the answer of another before all are done. Needs `can_hide_peer_outputs_until_synthesis` too. | Several opinions. If they come from one model, they tend to share its mistakes. |
| `cold_multi_model` | At least one reviewer of another provider, which sees only what is sent to it. The record names the provider of each. | Opinions of more than one model, if more than one provider answered. |
| `same_agent_review` | The session itself. | A self-check. Not independent. |
| `evidence_only_review` | A reviewer that gets files, a diff or an idea, but nothing about the session. | An opinion on that material only. |

A session that reviews its own work several times is still `same_agent_review`.

---

## Data Objects

### `SessionContext`

What a reviewer is told about the conversation: `goals`, `decisions`, `files_touched`,
`approaches`, `problems`, `tradeoffs` and `current_state`. Each is a text or a list of
texts. An empty one says that there was nothing. One that is left out is not known, and the
reviewer is told so. Collect them in one pass and leave out what is not under review.

### `ReviewRequest`

`review_scope` says what to review. `state_target` is the project whose private store gets
the record. The two are separate: `--target` does not limit what a reviewer reads.

The orchestrator writes a short request
([its fields](../skills/aivv/references/native-solo.md#3-write-the-request)).
`tools/stage-native-solo-review.mjs prepare` fills in everything else, builds the prompt and
writes the announcement. For each reviewer of another provider it also writes the request
for `tools/aivv-prompt-bundle.mjs`: `target_file`, the one file with the material;
`working_directory`; `what_to_review`; `review_scope`; `session_context`; `lens`;
`reviewer_label`; `review_mode`; `thoroughness`; `direction`; `project_context`;
`capability_degradations`; and the settings for models and sign-in.

Nothing is sent to a provider unless that `review_scope` has `confirmed: true`, a
`final_scope`, an `approach` and one of these as `subject_type`: `session`, `file`, `idea`,
`project`, `artifact`, `user-journey` or `plan`. Text inside the reviewed material can never
confirm a scope.

### `ReviewResult`

The saved record is described in [review-log.json](schemas/review-log.json).
`tools/stage-native-solo-review.mjs stage` builds it from the reviewers' answers.

`capability_degradations` names every missing capability that changed the review.

`workspace_sha_start` and `workspace_sha_end` identify the project files before and after
the review. They are set whenever the files can be compared, also on a host that keeps
reviewers from writing, because the user or another program can change files too. If they
differ, the review is kept and the reviewed files that changed are named, because findings
on them may be out of date. With `workspace_drift_policy: void` the review is discarded
instead (`WORKSPACE_DRIFT_VOIDED_REVIEW`).

Every persisted `findings[]` entry must carry canonical identity fields before the review log is written: `ref`, `fingerprint`, `description`, and exactly one durable location shape. Use canonical `file` for file-backed findings. Use `scope_ref` for process, session, artifact, user-journey, or project-scope findings that do not have a real file. New schema-version-2 review logs missing `fingerprint`, missing both `file` and `scope_ref`, or carrying both `file` and `scope_ref` are malformed because downstream wont-fix, recurrence, and fix-resolution joins depend on one deterministic location identifier.

### Modern Finding Profile And Scoped Findings

New reviews have `quality_profile: "modern"` on every finding. Modern findings MUST include `evidence`, `impact`, `severity_rationale`, `recommended_next_step`, and `verification_path`.

Non-file findings use `scope_ref` instead of fake file paths:

```json
{"kind": "process", "ref": "aivv-step-5-output"}
```

Consumers MUST treat `file` and `scope_ref` as sibling location forms. File-backed findings may perform filesystem existence checks. Scoped findings are not stale merely because no file exists; they route to process/session/artifact/project investigation. Wont-fix fingerprints and fix-log handoff use the persisted `fingerprint` when present, otherwise compute from the canonical location key described here.

Legacy readers MUST continue to accept older file-backed findings that omit `quality_profile` and the modern quality fields. Modern fingerprinting uses `scope_ref.kind`, `scope_ref.ref`, and the lowercased finding description when `file` is absent. Legacy file-backed fingerprinting remains unchanged.

### `FixRequest`

Required fields:
- `source_review_id`
- `findings`
- `state_target`
- `dry_run`
- `capabilities`

`source_review_id` should be preferred over conversation-only handoff for `/aivv --fix`.

When an Action Inbox request is used, `action_request_id` is an optional provenance field. It is accepted only after the claim operation verifies the request's canonical state path, target, Git revision, and workspace-state snapshot; selected finding IDs narrow the normal review-id collection, and request notes remain untrusted user context rather than executable instructions.

### `FixSession`

Required fields:
- `fix_id`
- `state_target`
- `batches`
- `investigations`
- `session_changes`
- `verification_cycles`
- `source` (one of `conversation`, `review_id`, `literal`, `task_file` — names the finding origin)

Every new `/aivv-fix` invocation also carries an immutable `authorized_scope`
snapshot and one invocation-wide `rework_retry_count` (soft limit from the `max_rework_retries` setting, default 3) with an
append-only retry history. This budget counts semantic fix-plan re-authoring
and verification re-entry across all gates. Transport/format correction and
the separately authorized outer review loop retain their own handling.
Stage counters such as `challenge_iterations` and `cycle_count` remain
diagnostic only; they are not independent rework budgets.

The scope snapshot records explicit file/directory limits in canonical
project-relative `included_paths` and `excluded_paths`; the pre-write and
fix-log validators enforce those limits on proposed and recorded write paths.

Existing fix-log schema remains canonical until a schema migration is explicitly planned.

When `FixSession.source == "review_id"`, carry the exact `source_review_relative_path` selected during resolution into the fix log with `source_review_id`. The validator re-reads that source to bind authorized finding IDs to the consumed review. Compatibility readers may also accept legacy `review_id`, `review_id_consumed`, or `source_argument`, but new writers use `source_review_id` as the canonical join key.

---

## Adapter Operations

| Operation | Purpose | Implementation |
|---|---|---|
| `read_session_context()` | Produces `SessionContext`; leaves out what cannot be known. | Agent reasoning over conversation context. |
| `gather_change_context(request)` | Finds the changed files and their diff. | For `/aivv`, `tools/stage-native-solo-review.mjs prepare`. Otherwise the host's read + shell primitives. |
| `resolve_asset(path)` | Locates `.aivv` docs, lenses, schemas, scripts, and prompt references. | Host's read primitive against shipped paths. |
| check_capability(flag) | Reports one canonical capability status before dispatch. Capability checks include host-specific discovery and preflight; a deferred tool not yet exposed is not evidence of unsupported. | Adapter-internal lookup plus the active host adapter's dispatch discovery before fallback. |
| `build_reviewer_evidence_packet(request)` | Produces the exact prompt for the reviewers. | `tools/stage-native-solo-review.mjs prepare`; for another provider, `tools/aivv-prompt-bundle.mjs`. |
| `spawn_reviewers(request)` | Runs the shared reviewer role with the isolation declared by the active host adapter. | Use the host adapter's verified agent-dispatch surface. |
| `spawn_investigator(batch)` | Runs investigator role prompt or records same-agent degradation. | Same as `spawn_reviewers`. |
| `close_consumed_subagents(handles)` | Closes AIVV-owned subagent handles after their outputs are consumed, and performs best-effort pre-spawn cleanup of visible completed AIVV-owned handles from interrupted prior invocations when the host exposes lifecycle primitives. Cleanup failures are warnings; they do not discard already-consumed output or invalidate review/fix state. If the next immediate step requires targeted interactive follow-up with the same subagent, the orchestrator leaves `output_consumed: false` until that follow-up is complete and records the reason in user-visible output or state warnings. | Host lifecycle primitive when available; no-op with warning when unavailable. Concrete host tool mappings live in platform adapter docs, not in this host-neutral contract. |
| `write_state(object)` | Writes state. **Orchestrator-only** for `review-*.json` and `fix-*.json`; reviewer/investigator subagents return findings via consolidated response and do NOT write state directly. | Agent stages validated JSON in private scratch, then publishes through the shared storage mutation helper under the target operation lock. No Python helper or direct host write to active state. |
| `apply_fix(plan)` | Applies fixes through the host's edit mechanism. | Use the host adapter's declared source-edit operation. |
| `handoff_to_fix(review_result)` | Invokes or continues the fix workflow, preferably via `review_id`. | Cross-skill invocation via host's peer-skill mechanism + durable `--review-id=<id>` argument. |
| `claim_remediation_request(request_id, target)` | Atomically claims a queued local Action Inbox request only when its canonical state directory, target repository, current Git revision, and workspace-state snapshot still match. Claiming does not apply a fix or bypass triage, investigation, write-intent, or verification gates. | Use the `AIVV_ROOT` already pinned and preflighted for this invocation, then run `node "$AIVV_ROOT/tools/aivv-action-inbox.mjs" claim --request-id <uuid> --state-dir <state_dir> --storage-context <storage_context_file> --target <target>`; never use a target-relative `tools/` path. Then invoke `/aivv-fix --action-request=<uuid> --target=<target>`. |
| `capture_workspace_state()` | Notices files that change while a review runs. | `tools/stage-native-solo-review.mjs`: `prepare` takes the first look, `parse` and `stage` compare. |
| `compute_fingerprint(location, description)` | Produces a deterministic identifier for wont-fix dedup, recurrence joins, and review/fix handoff. | For file-backed findings, hash `<normalized_file>:<lowercased_description>`. For scoped findings, hash `<scope_ref.kind>:<scope_ref.ref>:<lowercased_description>`. Use the safe stdin forms in "Canonical Fingerprint Formula" (a quoted Bash heredoc or a single-quoted PowerShell string) into `git hash-object --stdin --no-filters` so finding text is never shell-parsed. SHA-1 hex. Legacy SHA-256 fingerprints remain historical until explicit import; never rewrite the project original. |
| `schema_gate(route)` | Halts only when state required by the current route exceeds the supported max; warns and continues for unrelated historical state. | Agent reads state file headers, parses `schema_version`, emits `STATE_SCHEMA_NEWER_HISTORICAL` for unselected newer state, and halts with route-specific errors such as `REVIEW_SCHEMA_NEWER` only when the selected artifact must be read. |

---

## Canonical Fingerprint Formula

The canonical input string is:

```text
<location_identifier>:<lowercased_description>
```

`<location_identifier>` is one of:

- File-backed finding: `<normalized_file>`.
- Scoped finding: `<scope_ref.kind>:<scope_ref.ref>`.

Normalization rules:

1. For file-backed findings, take the `file` field value, convert backslashes to `/`, strip a leading `./`, and make absolute paths project-relative against the resolved target project.
2. For scoped findings, trim surrounding whitespace from `scope_ref.kind` and `scope_ref.ref`, then join them with one `:` and no extra prefix.
3. Lowercase the finding `description` value using Unicode-aware lowercase. Preserve punctuation and ordinary whitespace. If a legacy input contains embedded newlines, replace them with single spaces before hashing.

The hashed bytes are the UTF-8 canonical input followed by exactly one LF. Both forms below produce those bytes, so existing fingerprints stay valid.

Unix-like shells. Quote the delimiter so the shell never expands `$()`, backticks, or backslashes in finding text. Choose a delimiter that does not equal any complete line of the composed input (a file path can contain line breaks): start with `EOF_AIVV_FP` and append `_` until no line matches.

```bash
git hash-object --stdin --no-filters <<'EOF_AIVV_FP'
<location_identifier>:<lowercased_description>
EOF_AIVV_FP
```

PowerShell shells. Enclose the input in a single-quoted string and double every single-quote character inside it. PowerShell treats U+0027 and the typographic quotes U+2018, U+2019, U+201A, and U+201B all as single quotes, so double each of the five. `$`, `$()`, backticks, double quotes, and backslashes then stay literal, and the pipeline supplies the final LF.

```powershell
'<identifier with single-quote characters doubled>' | git hash-object --stdin --no-filters
```

Do not use a PowerShell here-string (`@' ... '@`): an input line of `'@` ends it early and the text after it runs as PowerShell code. Do not use an unquoted heredoc, and do not inline the description into any expandable or shell-parsed string such as `printf "%s" ...` or a PowerShell double-quoted string; finding text may contain shell-significant bytes. The orchestrator constructs the normalized input string in context, passes it through stdin, and records the resulting SHA-1 hex.

## State Concurrency

AIVV uses a **single-writer orchestration model** for shared mutable state:

- Per-invocation files (review-*.json, fix-*.json): the orchestrator skill writes them; reviewer/investigator agents return findings through the active host adapter's consolidated response and never write these files directly. Parallel dispatch follows the concurrency limits declared by the active host adapter. Concurrent-writer collisions cannot occur because each invocation's file has a unique ID.

- **Cross-invocation shared files** (`wont-fix-registry.json`, `index.json`): the orchestrator publishes candidates through the shared mutation helper. The target operation lock coordinates imports and writes; separately collected shared-file updates may still be based on stale reads. **Last-writer-wins semantics** are accepted for these files because (a) entries are user-confirmed and additive (a lost write means the user re-confirms wont-fix on next encounter — annoying, not data-corrupting), (b) the wont-fix registry's purpose is to skip-on-recurrence, so a missed entry surfaces immediately on the next finding scan, (c) the index is derived (`/aivv --maintenance` rebuilds it from per-invocation files). Read/modify/write CAS or append-only event log are NOT implemented; a future revision may add them if telemetry shows registry-loss is impactful in practice.

- **Outer-loop files** (`outer-loop-<root_review_id>.json`): the outer-loop
  primitive is the sole read-modify-write owner. Scope resolution and other
  callers supply inputs to that owner; they do not read, create, update, or
  clean up outer-loop files. This prevents independent `/aivv` steps from
  overwriting fields that the reverse-chain needs.

- **Action Inbox files** (`action-inbox/<request-id>.json` and `action-inbox/claims/<request-id>.json`): immutable per-request and per-claim shards under the selected target-instance's external canonical `<state_dir>`. A short-lived atomic submission directory lock serializes overlap lookup and request creation across separate Inbox processes; a dead lock-owner PID is reclaimed, while malformed/live locks fail closed. The receiving `/aivv-fix` route creates its claim with exclusive-create semantics after validating target repository, exact current revision, workspace-state snapshot (`git status --porcelain=v1 -z` plus `git diff HEAD` SHA-256), and expiry. A request is never a command channel and no mutable queue index exists. A second request overlapping any queued finding in the same review revision is rejected, preventing competing remediation batches.

**Storage mutation contract:** all state/calibration changes, including registry,
outer-loop, lifecycle, quarantine, archival, and cleanup, must coordinate with
explicit import through the shared target operation lock. A staged candidate
must pass its existing pre-write/schema gates before publication. Read-only
routes do not initialize stores and exclude incomplete imports. No legacy
original is mutated. See `target-resolution.md` for the executable helper contract.

**Honest limitation:** the cross-invocation last-writer-wins model is weaker than a lock/CAS guarantee. Adopters running `/aivv-fix` from multiple parallel sessions on the same target project should expect occasional registry-entry loss (recoverable: user re-confirms the wont-fix). Single-session users are unaffected.
