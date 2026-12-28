# Review-Log Schema (Step 7.5)

Before Step 8 auto-chain, write
`<state_dir>/review-<invocation_id>.json` for every non-voided review that ran
after its scope and final method were resolved and announced, including clean
reviews. Do not write a review log for a review held on genuine ambiguity,
missing authority, explicit ask-mode confirmation, or canceled scope, or voided
by workspace drift (earlier preamble writes: `scope-confirmation.md` Section 4).
The orchestrator writes this
log; reviewer agents are read-only.

## Publish the Review

Stage the complete JSON candidate in private invocation scratch. Use the pinned
`AIVV_ROOT` and the same storage context resolved at invocation start:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" publish-review \
  --context "$storage_context_file" --source "$candidate"
```

This is the only new-review write route. It checks the staged bytes against the
strict new-write contract, including the invocation/proposal/scope/method
binding. Set `target_project`, `review_scope.target_project`, and
`review_scope.state_target` to the bound context's canonical `target`. The
helper derives the filename from the validated `id` and creates the record under
the target lock, refusing an existing ID in active state or archive. A new
review must not name a fix; only a verified backfill sets that link. Do not
run a separate validator and generic `write` to publish a review.

On success, use the returned full `id` and show `Review saved: <id>` even for a
clean review. If the identity is reliable, the bound target is the normal Git
checkout root (not a subtarget or a different checkout), and the viewer can
access the store with no lock warning, offer
`From the same checkout: /aivv-view <full-id> --summary` only if the
[manual viewer command rules](viewer-hook.md#manual-viewer-command) also allow it.
Otherwise withhold the command. Outside native Case A, explain that reopening
needs the original bound store or context. Do not print a scratch context
filename, a private path, or a fix command in this footer.

Surface any returned cleanup warnings without retrying publication.
If `STORAGE_REVIEW_LOCK_CLEANUP_FAILED` was returned, defer the viewer and fix
chain until the storage lock is recovered. Do not show private paths in the
default summary. On any halt or write error, say `Review findings shown; review
not saved` with a safe reason.
Repair and retry only through `publish-review`; unless it succeeds, do not
claim a save, show a view link, run the viewer hook, or auto-chain to fix.

Invocation ID format: `YYYY-MM-DDTHH-MM-SS-<4-char-random-hex>`, computed at
invocation start.

## Required Top-Level Fields

Emit schema-version-2 logs in this order when present:

1. `schema_version: 2`
2. `id`
3. `command: "aivv"`
4. `status`: `completed`, `in-progress`, `failed`, `abandoned`, or
   `voided-workspace-drift`
5. `invoked_at`, `completed_at` in UTC `Z` form
6. `target_project`
7. `lens`: string for homogeneous review; array length N for multi-lens/KxM
8. `reviewers`
9. `review_mode`
10. `capability_degradations`
11. `trust_summary`
12. `decision_checkpoint`
13. `assurance_plan` when findings need objective closure evidence
14. required publication audit blocks: `review_scope`, `review_prompt_profile`,
    `reviewer_roster`; optional `plan_review`, `reviewer_evidence_packet`,
    `lens_detection`, `severity_calibration`
15. optional `workspace_sha_start`, `workspace_sha_end`
16. `findings`
17. optional `runtime_evidence_ingest`
18. `warnings`

Trust summary mirrors the rendered Trust Card. Decision checkpoint records
`required`, `reason_codes`, `interactive`, `outcome`, `selected_finding_refs`,
and `recorded_at`. Assurance plan records required evidence and acceptance
criteria joined to finding refs.

`review_scope` shape:
`{subject_type, final_scope, target_project, state_target, evidence_sources,
included_files, excluded_or_dropped_scope, scope_confirmation}`. `subject_type`
includes `session`, `file`, `idea`, `project`, `artifact`, `user-journey`, and
`plan`.

`plan_review` shape:
`{plan_path, implementation_verified:false, verify_skip_reason}`.

`review_prompt_profile` should prefer hashes/metadata over raw prompt content
and set `full_prompt_available:false` when content is omitted.

`reviewer_roster` entries:
`{label, display_name, dispatch_path, provider?, model?, model_source?,
reasoning?, lens, status, status_reason?, finding_refs}`. For strict new logs,
record unavailable provider/model/reasoning settings as `null` and display them
as `unreported`. For a native host-inherited model whose exact name is
unavailable, use `model:"inherited"` and
`model_source:"host-inherited-unreported"`; the confirmed method display renders
that sentinel as `inherited/unreported`.

`lens_detection` shape:
`{mode, floor_matches, high_risk_matches, ceiling, applied, not_applied,
user_choice, lens_origin, suppression_reason}`. Persist only redacted/capped
`trigger_excerpt` values.

`review_scope.scope_confirmation` shape for a review that actually ran (the
historic field name is retained; see the canonical scope-resolution procedure in
[`scope-confirmation.md`](scope-confirmation.md)):
`{mode, was_trivial, classification_reason, proposed_scope, options_offered,
invocation_id, proposal_id, proposal_revision, user_choice, confirmed_scope,
resolved_method, dropped_scope?, suppression_reason}`. `confirmed_scope` must
exactly equal the sibling `review_scope.final_scope`; `resolved_method` is the
structured method record whose `display` value was shown to the user. It
includes review mode, reviewer count, ordered lenses, thoroughness, direction,
severity model, replication, and per-reviewer label/lens/dispatch path plus
provider/model/reasoning settings. New review writes must emit
`review_prompt_profile` and `reviewer_roster` so the validator can compare the
confirmed method with the executed method. The method shape is
`{display, review_mode, reviewer_count, lenses, thoroughness, direction_enabled,
severity_model, replication_count, reviewers:[{label, lens, dispatch_path,
provider, model, reasoning}]}`. `display` is the canonical,
validator-reconstructed method line shown to the user; `reviewers` is ordered
exactly like the executed roster. Copy each roster value. Store unavailable
values as `null`; for a host-inherited model with no exact name, use the roster
sentinel `model:"inherited"`, which is displayed as `inherited/unreported`.
`proposal_id` is bound to the
top-level `id`/`invocation_id` and invocation-local revision; superseded or
cancelled proposals are never persisted as approvals. Omit on early exits,
voided reviews, or a hold before scope/method resolution. `mode` records the
resolved `announce` or `ask` policy. The default is `announce`; a manually
configured ask preference or explicit `--ask-scope` remains visible in the
record. Historical logs without proposal fields remain readable.

`severity_calibration` shape:
`{model:"impact_likelihood", under_rating_mirror, track_split,
track_disagreement}`.

## Predecessor Linkage

If `--predecessor-review-id=<id>` is explicit, honor it; `none` suppresses
auto-detection. Otherwise list/read visible completed prior review logs through
the cached storage context (including archive) within 24h, require
target match, an intervening `/aivv-fix`, and Jaccard overlap of finding files
>= 0.7. First match wins and records `predecessor_review_id` plus
`predecessor_detection_method:"auto-heuristic"`.

For predecessor fix backlinks on an existing review, use the separate
[`backfill-review` route](../../aivv-fix/references/document-and-calibration.md#predecessor-backfill-on-fix-log--review-log).
It preserves legacy review readability without accepting legacy shape for new
reviews.

Prefer building and validating the candidate in one step with `aivv-review-log.mjs`:

```bash
node "$AIVV_ROOT/tools/aivv-review-log.mjs" <request.json | -> > <new-review-log.json>
```

Every structured audit block is checked against its durable shape: `review_scope`,
`reviewer_roster`, `plan_review`, `review_prompt_profile`, `reviewer_evidence_packet`,
and `provider_trust`. Include the required publication blocks listed above.
A malformed block halts with a reason naming it, such as
`review-log-review-scope-invalid`. Write `review_scope.evidence_sources` as objects
with `kind` + `summary` (never bare strings), and `review_prompt_profile.redaction_summary`
as an object (never a prose string): both shapes were written by real orchestrators
obeying an earlier version of this file, and both break `aivv view --html`.

Include additive `storage_context` provenance as permitted by the durable schema:
`instance_key`, bound `target_project`, and original `policy_target`. Resolve
current policy on handoff; this metadata does not authorize an auto-apply decision.
Normalize file-backed finding paths relative to the bound target without changing
their original absolute referents.

## Canonical JSON Form

- 2-space indent, no tabs, exactly one trailing newline.
- Raw UTF-8; do not escape ordinary non-ASCII characters.
- Omit absent optional fields; do not write null unless a field explicitly uses
  null as meaningful.
- Empty arrays are compact `[]`.
- Normalize paths to POSIX separators.
- JSON-escape control characters; `workspace_sha_*` may contain NULs.
- Materialize candidates in private invocation scratch, then publish through the
  shared storage mutation helper; do not use direct host writes for active state.

## Findings Array

### Native solo review (Case A)

**Prepare before announcement and dispatch.** Use the exact cached
`storage_context_file` and private invocation scratch paths `intent`,
`prepared`, `reviewer_message`, `completion`, and `candidate`. Write JSON with
a host file tool or serializer, not by interpolating it into shell source.

Complete intent example for Antigravity `/aivv temperature.js --lens=code
--reviewers=1 --target=...`. Replace example values with the actual invocation,
authorized scope, and resolved settings. Omit derived fields (`display`,
`proposal_id`, `invocation_id`, `confirmed_scope` and the bound target paths).
Set `policy_target` only if the original policy lookup target differs. Include
the actual in-target files for a direct file or plan review.
Pass the Step 1.5 resolved `workspace_drift_policy` (`investigate` by default)
and the known session-scope file paths in `session_scope_files`, as literal
target-relative paths, from session/scope resolution before dispatch. Do not
infer paths from the subsequent drift or from the reviewer's result.

```json
{
  "id": "2026-11-05T20-45-00-ab01",
  "invoked_at": "2026-11-05T20:45:00Z",
  "capability_degradations": [],
  "workspace_drift_policy": "investigate",
  "session_scope_files": ["temperature.js"],
  "review_scope": {
    "subject_type": "file",
    "final_scope": "Review temperature.js for conversion correctness.",
    "included_files": ["temperature.js"],
    "scope_confirmation": {
      "mode": "announce",
      "was_trivial": true,
      "classification_reason": "explicit-file",
      "proposed_scope": "Review temperature.js for conversion correctness.",
      "options_offered": [],
      "proposal_revision": 1,
      "user_choice": "explicit-request-announced",
      "resolved_method": {
        "reviewer_count": 1,
        "lenses": ["code"],
        "review_mode": "cold_single_review",
        "thoroughness": "balanced",
        "direction_enabled": true,
        "severity_model": "legacy_4pass",
        "replication_count": 1,
        "reviewers": [{"label":"solo","lens":"code","dispatch_path":"native","provider":null,"model":"inherited","reasoning":null}]
      }
    }
  }
}
```

```bash
node "$AIVV_ROOT/tools/stage-native-solo-review.mjs" prepare \
  "$storage_context_file" "$intent" "$prepared"
```

Use stdout's `announcement.final_scope` and `announcement.method` for the exact
user-visible announcement, and its `dispatch_suffix` literally in the native
dispatch body. Retain stdout's `prepared_sha256` as `$prepared_sha256` in
parent invocation state **separately** from the private `prepared` file. Never
recompute it from that file, accept it from the reviewer, or send it in the
prompt. On Antigravity bind the original value in each fresh shell. For ask
mode, prepare the final authorized revision and announce it before dispatch.

The helper captures workspace state before dispatch and rechecks it on both
`parse` and `stage`; do not supply `workspace_sha_start` or `workspace_sha_end`.
`workspace_guard.kind` is `git` (including an unborn branch, scoped to the
bound target), `scoped-files` (only the listed files and their in-target
referents), or `unavailable` (no verified comparison). Non-Git targets and
initial Git spawn denial use the latter two modes. Surface scoped coverage
or the unavailable reason before dispatch and in the Trust Card; the helper
records these limits in the log. Failed required capture or loss of an existing
comparison halts; observed changes follow the configured Step 6.0 policy.
`parse` and `stage` return `workspace_guard.status` (`unchanged`, `drift`, or
`unverified`); surface allowed drift as directed in Step 6.0. `stage` records
its drift warning in the candidate. Git checks cannot see all ignored/untracked
content changes; explicitly included files are checked by content.

**Parse the raw result, then finalize.** Write only the owned reviewer's exact
message body to `reviewer_message`. A clean message is only this block (plus
optional whitespace); prose and the findings heading are not allowed:

```jsonl
(no findings)
```

Use the same file for both commands below. Do not extract or reconstruct JSONL
by hand. If the parser reports `REVIEWER_OUTPUT`, apply the single corrective
follow-up in [Case A](review-dispatch-lifecycle.md#case-a-n--1); `PARENT_INPUT`
means stop without asking the reviewer to correct anything.

```bash
node "$AIVV_ROOT/tools/stage-native-solo-review.mjs" parse \
  "$storage_context_file" "$prepared" "$prepared_sha256" "$reviewer_message"
```

Use the parsed prose and findings to render the Trust Card and record the
decision checkpoint. Write `completion` with the parser's `message_sha256`,
the actual UTC `completed_at`, `trust_summary`, `decision_checkpoint`,
`assurance_plan` for findings, and applicable audit blocks (`warnings`, `plan_review`,
`reviewer_evidence_packet`, `lens_detection`, `severity_calibration`,
predecessor linkage, or prompt audit metadata). Include any drift warning from
`parse` in `warnings` even if later staging sees the workspace restored. Join assurance and decision
refs to the parsed IDs. The Trust Card uses the actual `solo` label and lens,
with `agreement: "single"` for findings or `"clean"` only for the explicit
clean result. Do not supply a second scope, method, target, status, or findings
array in `completion`.

Complete completion example for that review with one finding `F001`. Replace
the `message_sha256` placeholder with the exact `parse` stdout field and use
the actual UTC times, Trust Card values, checkpoint decision and assurance
evidence/criteria; do not copy example facts into a live review. For a genuinely
clean result, set agreement to `clean` and omit `assurance_plan`.

```json
{
  "message_sha256": "<parse.message_sha256>",
  "completed_at": "2026-11-05T20:45:01Z",
  "trust_summary": {
    "review_mode": "cold_single_review",
    "reviewers": {"count":1,"labels":["solo"]},
    "lenses": {"applied":["code"],"detected":[]},
    "agreement": "single",
    "filtering": {"hidden_count":0,"forced_show_count":0},
    "evidence_posture": ["Inspected the conversion expression; did not run it."],
    "high_risk_not_applied": [],
    "capability_degradations": []
  },
  "decision_checkpoint": {"required":false,"interactive":false,"reason_codes":[],"recorded_at":"2026-11-05T20:45:01Z"},
  "assurance_plan": {
    "scope": "Review temperature.js for conversion correctness.",
    "criticality": "medium",
    "required_evidence": [{"id":"E001","kind":"test-output","required":true,"applies_to_finding_refs":["F001"]}],
    "acceptance_criteria": [{"id":"C001","statement":"32°F converts to 0°C and 212°F converts to 100°C.","applies_to_finding_refs":["F001"]}]
  }
}
```

```bash
node "$AIVV_ROOT/tools/stage-native-solo-review.mjs" stage \
  "$storage_context_file" "$prepared" "$prepared_sha256" "$reviewer_message" "$completion" "$candidate"
```

The helper revalidates the cached context and unchanged proposal, re-parses
the same message, checks the snapshots and completion, and stages only a
strictly valid candidate. It derives the roster, prompt settings, finding
IDs, and Git-compatible fingerprints without inventing evidence. A successful
stage is not a save: use `publish-review` above with that same cached context.
On stage or publish failure, report not saved, close the owned handle, and
skip calibration, viewer, and auto-chain. Defer Case A calibration until
publication succeeds.

### Other review modes

For single/same-agent reviews, use parsed reviewer JSONL. For multi-review or
multi-model, use synthesized post-dedup findings, not raw per-reviewer findings.

Each new finding must include:

- `ref`
- `fingerprint`
- `severity`
- exactly one location: `file` (+ optional `line`) OR `scope_ref`
- `description`
- `agreement`
- optional multi-lens `lens` only when top-level `lens` is an array
- optional impact-likelihood fields: `impact_tier`, `likelihood`, `value`,
  `effort`, `category`
- `quality_profile:"modern"`
- non-empty `evidence`
- `impact`
- `severity_rationale`
- `recommended_next_step`
- `verification_path`
- complete `proportional_remediation` (`present_problem`,
  `simplest_viable_correction`, `net_complexity`,
  `why_current_shape_insufficient`)

Do not invent fake file paths for process/session/project findings. Use
`scope_ref` instead.

Fingerprint formula: after finalizing location and description, hash
`<normalized_file>:<lowercased_description>` for file-backed findings, or
`<scope_ref.kind>:<scope_ref.ref>:<lowercased_description>` for scoped findings.
Use the runtime-contract `git hash-object --stdin --no-filters` SHA-1 formula.
`aivv-review-log.mjs` computes it; `publish-review` refuses a review with a
missing or different fingerprint.

Homogeneous reviews omit `findings[].lens`; top-level `lens` already applies.
Multi-lens/KxM reviews set per-finding lens as follows:

- `lens-domain-catch`: single catching lens.
- `cross-lens-convergence`: array of distinct contributing lenses.
- `intra-lens-convergence`: single lens of the agreeing M-block.
- Other agreements: omit per-finding lens.

When top-level `lens` is an array, its length must equal `reviewers`.

## Runtime Evidence Ingest

Runtime evidence is a post-review helper mutation, not reviewer output:

```bash
node "$AIVV_ROOT/tools/runtime-evidence.mjs" ingest --review <review-log.json> --results <playwright-results.json> [--manifest <manifest.json>]
```

The helper may update only `findings[].runtime_evidence`,
`findings[].epistemic_modes`, `findings[].evidence_modes_diversity`,
top-level `runtime_evidence_ingest`, and append-only warnings.

A failed probe refutes its finding only when the failure message starts with the
probe's own `finding condition:` label. A page that did not load or an element
that was not found is recorded as `error`, and an unconfigured probe as
`skipped`; neither counts as evidence.

Runtime evidence must carry manifest identity: `probe_id`, `review_id`,
`finding_ref`, `finding_fingerprint`, and `assertion_polarity`. `review_id` and
`finding_ref` must match the log. `ran_at` and `updated_at` must be RFC 3339.

## Voided And Error Handling

If Step 6.0 voided the review with `WORKSPACE_DRIFT_VOIDED_REVIEW`, do not write
a review log. On a publication failure follow the not-saved rule above.

## Canonical Example (Validator-Verified)

```json
{
  "schema_version": 2,
  "id": "2026-12-06T08-00-00-a1b2",
  "command": "aivv",
  "status": "completed",
  "invoked_at": "2026-12-06T08:00:00Z",
  "completed_at": "2026-12-06T08:01:00Z",
  "target_project": "/path/to/project",
  "lens": "general",
  "reviewers": 1,
  "review_mode": "cold_single_review",
  "capability_degradations": [],
  "trust_summary": {
    "review_mode": "cold_single_review",
    "reviewers": { "count": 1, "labels": ["reviewer-1"] },
    "lenses": { "applied": ["general"], "detected": [] },
    "high_risk_not_applied": [],
    "agreement": "single",
    "capability_degradations": [],
    "filtering": { "hidden_count": 0, "forced_show_count": 0 },
    "evidence_posture": ["session-activity", "git-diff"]
  },
  "decision_checkpoint": {
    "required": false,
    "reason_codes": [],
    "interactive": false,
    "selected_finding_refs": [],
    "recorded_at": "2026-12-06T08:01:00Z"
  },
  "assurance_plan": {
    "scope": "Verify the CSS parity fix.",
    "criticality": "low",
    "required_evidence": [
      {
        "id": "EV-01",
        "kind": "test-output",
        "required": true,
        "applies_to_finding_refs": ["F001"]
      }
    ],
    "acceptance_criteria": [
      {
        "id": "AC-01",
        "applies_to_finding_refs": ["F001"],
        "statement": "The CSS lint test passes."
      }
    ]
  },
  "review_scope": {
    "subject_type": "session",
    "final_scope": "Session CSS changes.",
    "target_project": "/path/to/project",
    "state_target": "/path/to/project",
    "included_files": ["css/example.css"],
    "excluded_or_dropped_scope": ["Unrelated modules."],
    "evidence_sources": [
      { "kind": "git-diff", "summary": "Changed CSS rules" }
    ],
    "scope_confirmation": {
      "mode": "announce",
      "was_trivial": false,
      "classification_reason": "Explicit review request",
      "proposed_scope": "Session CSS changes.",
      "options_offered": [],
      "invocation_id": "2026-12-06T08-00-00-a1b2",
      "proposal_id": "2026-12-06T08-00-00-a1b2:scope:1",
      "proposal_revision": 1,
      "user_choice": "announced",
      "confirmed_scope": "Session CSS changes.",
      "resolved_method": {
        "display": "1 reviewer; mode cold_single_review; lenses general; balanced depth; 1 reviewer per lens; direction off; severity model legacy_4pass; reviewer-1/general via subagent provider=unreported model=inherited/unreported reasoning=unreported",
        "review_mode": "cold_single_review",
        "reviewer_count": 1,
        "lenses": ["general"],
        "thoroughness": "balanced",
        "direction_enabled": false,
        "severity_model": "legacy_4pass",
        "replication_count": 1,
        "reviewers": [
          {
            "label": "reviewer-1",
            "lens": "general",
            "dispatch_path": "subagent",
            "provider": null,
            "model": "inherited",
            "reasoning": null
          }
        ]
      }
    }
  },
  "review_prompt_profile": {
    "prompt_name": "reviewer-prompt-template",
    "lens": "general",
    "thoroughness": "balanced",
    "direction_enabled": false,
    "severity_model": "legacy_4pass",
    "reviewer_count": 1,
    "full_prompt_available": false,
    "redaction_summary": { "redacted_values": 0, "blocked_paths": [], "warnings": [] }
  },
  "reviewer_roster": [
    {
      "label": "reviewer-1",
      "display_name": "Reviewer 1",
      "dispatch_path": "subagent",
      "provider": null,
      "model": "inherited",
      "model_source": "host-inherited-unreported",
      "reasoning": null,
      "lens": "general",
      "status": "completed",
      "finding_refs": ["F001"]
    }
  ],
  "findings": [
    {
      "id": "F001",
      "ref": "F001",
      "quality_profile": "modern",
      "fingerprint": "c3fb74434af5ed973b8d9b9ccfb65140a6d0781d",
      "severity": "MINOR",
      "confidence": "HIGH",
      "category": "code-bug",
      "file": "css/example.css",
      "line": 10,
      "summary": "Missing CSS rule in trimmed profile.",
      "description": "Missing CSS rule in trimmed profile.",
      "agreement": "solo",
      "evidence": [
        { "kind": "internal-repo", "ref": "css/example.css:10", "excerpt": "selector omitted" }
      ],
      "impact": "Element renders unstyled on trimmed route.",
      "severity_rationale": "Bounded visual defect on one route.",
      "recommended_next_step": "fix-now",
      "verification_path": "Add rule and run CSS lint test.",
      "proportional_remediation": {
        "present_problem": "Rule missing from trimmed profile.",
        "simplest_viable_correction": "Move rule into shared stylesheet.",
        "net_complexity": "Zero net added complexity.",
        "why_current_shape_insufficient": "Trimmed profile excludes the current sheet."
      }
    }
  ],
  "warnings": []
}
```
