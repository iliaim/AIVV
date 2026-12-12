# AIVV Orchestration Workflow

Open only for actual `/aivv` review execution. Contract lookups stay in
`../SKILL.md`.

## Native solo gate (Case A)

Before spawning, open [native solo review](review-log-schema.md#native-solo-review-case-a)
for the exact JSON examples and commands. Once scope and method are resolved,
`prepare`; announce its exact scope/method, retain its digest separately, and
append its suffix to the native dispatch prompt. After dispatch, parse the
owned raw message, stage the reviewed result, strictly `publish-review`, then
clean up the owned handle. Never substitute prose for this sequence. On halt,
report not saved, clean up owned handles, and skip calibration, viewer and fix.

For plain Case A, the success footer is exactly `Review saved: <full id>`,
plus the read-only reopen command only when the documented reopen conditions
are met. No extra next-step offer, `/aivv-fix` command or fix handoff. An
explicit request (`--fix` or configured `auto_chain_fix: always`) may enter
the existing Step 8 gate, never the receipt.

## Progress and Hand-Back

**MUST-READ:** [`.aivv/session-continuity.md`](../../../.aivv/session-continuity.md)
before registering progress. It owns the progress items, marking each in
progress as its phase begins, merging them into the session's existing list
without replacing it, and handing control back when the run ends.
Every ending of the outermost run follows its Hand back section,
including a held or cancelled scope question and early halts.

Workflow outline. Each phase names the step headings below that carry it out.
`/aivv` step numbers elsewhere, including the `/aivv` row of the progress table
in `.aivv/session-continuity.md`, refer to these headings:

- Parse arguments: Step 1
- Setup/eval/maintenance early branch: Steps 1.2, 1.95 (maintenance exits in Step 1)
- Extract structured session context: Step 2
- Gather change context: Step 3
- Scope resolution: Step 3.4
- Lens composition/detection: Steps 1.4, 3.5/3.6
- Construct reviewer prompt: Step 4
- Dispatch reviewers: Step 5
- Present results: Step 6
- Self-calibration: Step 7
- Review log: Step 7.5
- Optional viewer hook: Step 7.6
- Optional `/aivv-fix` handoff: Step 8

Steps 1.5 (preferences), 1.9 (preamble), and 7.5.5 (cleanup) support these
phases.

## Step 1: Parse Arguments

After help/setup/eval/maintenance early exits and the AIVV runtime preflight,
allocate one invocation ID before reading state, extracting session context, or
asking a scope question. Reuse it for every proposal ID and the eventual review
log. A scope/method revision increments the proposal revision only; it never
creates a new invocation ID.

Use `argument-parsing.md` for non-default flags, ambiguous positionals, config,
runtime, eval, maintenance, setup, or help paths.

Always extract `--reviewers=N`, `--lens=...`, `--target=<dir>`, `--fix`,
`--dry-run`, `--plan`, `--setup`, `--help`, `--eval`, runtime-evidence flags,
per-run lens/scope/thoroughness/direction/multi-model overrides, and first bare
integer shorthand.

For review defaults, `--target=<dir>` scope, `--dry-run` semantics, and plan-mode parser state and the not-verified surfacing rule, see [../SKILL.md](../SKILL.md) Contract Snapshot — the canonical source; do not restate here.

Parser guardrails: `--thoroughness=fast|balanced|thorough|exhaustive`; extract `--direction`/`--no-direction` before config binding.

Early exits: `--help`, config-only, `--setup`, `--eval`, `--maintenance`.

## Step 1.2: Setup

If `--setup`, run `setup-wizard.md` and return. No dispatch, log, calibration,
or auto-chain.

## Step 1.4: Lens Composition

After parsing N/K/M, derive provisional `reviewer_lens_assignments`. Recompute
after preferences and smart-lens detection.

Use `review-shape-resolution.md`; `lens-composition.md` owns the K/M/N matrix.

## Step 1.5: Preferences

Use `preferences.md`. Resolve `CLI > project config > user config > schema
defaults`. Recompute lens assignments when preferences fill reviewer/lens/M.
`--config-show` and `--config-get` read preferences; config-init/set, setup,
and help skip.

## Step 1.9: Preamble

Bind the target/storage context from `.aivv/target-resolution.md`, then run
`.aivv/state-maintenance.md` for route-sensitive schema checks and authorized
external-only stale-session reaping. Legacy history is read-only; no automatic
migration or global temp cleanup. Newer selected/required state schema hard-errors;
unrelated newer historical state warns.

**First-run notices (one-time; lens + scope).** After Step 1.5 has resolved or
created the user config, read `~/.aivv/config.json`'s
`_walkthrough_hints_shown` map once (initialize it to `{}` when absent) and
snapshot BOTH markers from it (`lens_seen = lens_detection_v1 present and
non-null`, `scope_seen = scope_confirmation_v1 present and non-null`) before
emitting either — reading both before writing either is load-bearing, else a
fresh install collapses into case (b). Branch:
- (a) `!lens_seen && !scope_seen` (fresh install): emit ONE combined notice; mark both.
- (b) `lens_seen && !scope_seen` (common upgrade): emit the scope-only notice; mark `scope_confirmation_v1`.
- (c) `!lens_seen && scope_seen` (unusual): emit the lens-only notice; mark `lens_detection_v1`.
- (d) both seen: emit nothing.

Queue these markers in invocation memory for native Case A. If the route is
not resolved yet, hold them until it is known. For other modes, persist the
Step 1.9 markers after notice display as before (if the route is resolved
later, write when known). Preserve the complete user config, stamp applicable
markers in UTC ISO 8601 and write atomically; warn and continue on failure.
If the user config is unavailable or unreadable after Step 1.5's warning, skip
both notices and continue without a second warning.

The notices fire before Step 3.4; first-run preference initialization at
Step 1.5 and authorized maintenance above are separate preamble effects.

## Step 1.95: Eval

If `eval = true`, run `eval-harness.md` and return. Do not continue into normal
review steps.

## Step 2: Session Context

Reviewer subagents do not see conversation history. Make one bounded extraction pass over the host-available conversation context before git diff: full-session for a session review, artifact-relevant history for a file, idea, or plan review. For each of the seven categories below, record exactly one status—`observed`, `none`, or `unavailable`—with a compact summary for `observed`. Do not count messages or return to rescan a category because its status is missing. Use `none` only when the selected context was available and the pass found no evidence; use `unavailable` when the host cannot provide that category or the available history is incomplete enough that absence cannot be claimed. Keep earlier goals, constraints, and decisions that explain the current state; do not use a recent-messages-only cutoff. Reviewer subagents receive only the resulting scoped context, not the raw conversation.

- Goals & objectives
- Decisions, with unverified correctness claims marked
- Files touched, or unavailable marker
- Approaches tried
- Problems encountered
- Trade-offs
- Current state

For session reviews, extract from the full conversation once. For file/idea/plan
routes, extract from artifact-relevant history once. If fewer than three
categories have substance, prepend the limited-context warning. Record
`multi_topic: true|false`. After Step 3.4 resolves or narrows `final_scope`,
filter every extracted category to that scope before prompt construction; remove
content about `dropped_scope`. If a mixed summary cannot be separated without
re-scanning, omit it and mark the category `unavailable` for the narrowed scope.
Do not send excluded-topic context to reviewers. Compute `lens_ceiling` only
after this filter, against the resolved session subset.

For codemod/bulk-rename/formatter sessions, prepend to the reviewer prompt: `⚠️ This session involved mechanical/automated changes. Diff volume does NOT reflect decision count.` so bulk output is not over-weighted as review surface.

**`trigger_excerpt` redaction (load-bearing; order matters): redact FIRST, cap to 80 chars SECOND.** Redact secret/PII shapes — ≥16-char hex/base64 runs, `sk-`/`pk-`/`AKIA`/`ghp_` prefixes, `password=`/`token=`/`key=` values, email addresses → replace the span with `[redacted]`; THEN truncate to 80 chars, dropping any `[redacted]` token the cut would split. Cap-then-redact could leak a partial secret straddling char 80; redact-then-cap cannot. If the only triggering text is sensitive, store `trigger_excerpt: "[redacted]"` (never the raw secret).

## Step 3: Change Context

Plan mode:
- Read plan/spec/proposal as primary evidence.
- Include under `## Plan Under Review (PRIMARY - forward-looking)`.
- Skip implementation diff VERIFY and set `implementation_verified = false`.
- Include cheap supporting context only.
- Prompt must include: `Forward-looking plan review: implementation VERIFY is skipped; evaluate plan soundness, assumptions, sequencing, scope, evidence, and simpler alternatives.`

No argument: when Git is available, gather `git status`, staged/unstaged diffs
excluding lock/build/dist, and recent session commits since last review or last
6 hours. Cap displayed commits at 50 and diff near 300 lines. If Git is
unavailable or there is no diff, continue with available conversation and
non-code materials; Git is not a review prerequisite.

File path: read specified files and include artifact-relevant session context.
Quoted text: treat as idea/approach to challenge.

## Step 3.4: Scope Resolution And Announcement

Use `review-shape-resolution.md` and `scope-confirmation.md` to establish
`final_scope` and its provenance. After resolving the final lens/depth method
in Step 3.5/3.6, build the `resolved_method` record defined in `scope-confirmation.md`. Use that same record
to render the proposal, configure dispatch, and populate the reviewer roster
and prompt profile in the audit log; do not independently reconstruct the
method at any of those points. Announce the goal, subject, material boundaries,
relevant questions/strategy, and method together before dispatch; when to ask
instead, and when to hold, is per `scope-confirmation.md` Sections 1 and 4.

## Step 3.5/3.6: Lens Detection And Method Resolution

After `final_scope` is resolved, use `review-shape-resolution.md` to apply
deterministic floors, recompute `reviewer_lens_assignments`, and resolve
`lens_detection_mode`. Then create the immutable proposal tuple from the current
invocation ID, revision, `final_scope`, and canonical `resolved_method`, and
apply the proposal lifecycle, announce/ask, and hold rules in
`scope-confirmation.md` before Step 4. `--auto-lens` means smart;
`--no-auto-lens` means off.

For native Case A, prepare the final proposal with the helper in
`review-log-schema.md` before the user-visible announcement. Use the prepared
scope/method, not a separately reconstructed line. The helper captures its
start snapshot; a superseded revision needs a fresh scratch header and digest.

## Step 4: Reviewer Prompt

Use `reviewer-prompt-template.md` under the Prompt Construction rules in
`review-dispatch-lifecycle.md`. Native prompts may use compact pointers;
provider-backed prompts must be self-contained.

Keep `Session Activity` before code, include metadata, capability degradations,
lens coverage, and final/dropped scope.

## Step 5: Dispatch

Read `review-dispatch-lifecycle.md` before native dispatch, cleanup, or
same-agent fallback. Confirm `review_mode`; for non-Case-A paths capture
pre-dispatch workspace state as required by the adapter.

For Case D, read `multi-model-dispatch.md`; provider prompts use
`tools/aivv-prompt-bundle.mjs`.

## Step 6: Present Results

Read `result-rendering-policy.md`. Load `setup-hint.md` or
`consensus-output-templates.md` only when that policy points to them. For Case D
synthesis, reopen the synthesis section of `multi-model-dispatch.md`.
For native solo (Case A), parse the exact owned result (the helper checks drift)
with the helper in `review-log-schema.md` before rendering the Trust Card or
findings. Follow Case A's one-correction rule; never treat a malformed or
missing sidecar as clean. Defer setup/walkthrough marker writes until saved.

## Step 7: Self-Calibration

Read `self-calibration.md` before writes. Append JSONL to this invocation's
per-invocation shard `<calibration_dir>/<lens>/<invocation-id>.jsonl`
(per-invocation sharding contract); never hardcode lens; uppercase severity; write `review_meta`; skip `WORKSPACE_DRIFT_VOIDED_REVIEW`.
For native Case A, defer this entire step until `publish-review` at Step 7.5
succeeds without a lock-cleanup warning; skip it on any halt.

## Step 7.5: Review Log

Before building the log, record `decision_checkpoint` using the decision
checkpoint section of `auto-chain-handoff.md`, even when no chain is requested.
That step records the decision but does not invoke a fix.

Read the publish rule at the top of `review-log-schema.md`. Use only
`storage-paths.mjs publish-review` to save a review for every
actual review that resolved and announced scope/method and ran, including clean
reviews. Do not write it for a review held on a genuine scope or authority
question. Persist lens detection, scope-resolution audit, plan_review, severity calibration, predecessor linkage, and
impact-likelihood extension fields.
For Case A, use the native solo staging procedure there before marking the
result consumed and attempting publication.

Only for native Case A, after successful publication without a lock-cleanup
warning, flush all queued Step 1.9 and Step 6 markers together: re-read the
current user config, stamp only queued markers still absent/null with the
current UTC ISO 8601 timestamp, preserve all other data and write atomically.
If the read or write fails, warn and continue. On hold, failure or a
lock-cleanup warning, discard the queue without a write.

Only on successful publication, show
`Review saved: <full id>` (no private paths). Follow `review-log-schema.md`
for when to offer the read-only reopen
command. Do not open the viewer or chain to fix on a lock-cleanup warning.
If staging or publication halts, say the findings were not saved; skip
deferred Case A writes, Step 7.6 and Step 8 and do not offer a view link.
Still perform cleanup of the owned handle.

## Step 7.5.5: Cleanup

Read `review-dispatch-lifecycle.md` before cleanup.

## Step 7.6: Viewer Hook

Read `viewer-hook.md` only after publication succeeds and viewer behavior is
enabled.

## Step 8: Auto-Chain

Use the durable handoff section of `auto-chain-handoff.md` only after publication
succeeds and `/aivv --fix` or config auto-chain is requested. Do not infer a
fix request from findings or the plain Case A receipt. Chain via durable
`--review-id`, propagate `--target=` and
`--dry-run`, and run stale-cache canary behavior before relying on fresh install
state.

When the `/aivv-fix` run ends, continue at Ending below. That run is nested in
this one, so it returns control here instead of handing back itself.

## Ending

When this run is the outermost AIVV run, close its progress items, including
those of a nested `/aivv-fix` run, and hand control back per the Hand back
section of `.aivv/session-continuity.md`. When this run is nested, return
control to the enclosing run instead.
