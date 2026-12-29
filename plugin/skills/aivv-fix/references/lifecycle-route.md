# Lifecycle selectors: routing and write-back

These options continue work on an incident, problem or issue record that is already in AIVV's state folder. AIVV has no command that creates one; a record is a JSON file written to its [schema](../../../.aivv/schemas/README.md).

Read only when `--incident`, `--problem`, `--issue`, or `--github-issue` was extracted (Step 1), and again before any lifecycle write-back (Step 5). Flag syntax is in [fix-flags.md](fix-flags.md).

## Contents

- [Lifecycle selector routing](#lifecycle-selector-routing)
- [Lifecycle write-back rules](#lifecycle-write-back-rules)

## Lifecycle selector routing

If any lifecycle selector was extracted, route it before ordinary source parsing:

1. Reject more than one lifecycle selector with `lifecycle-selector-conflict` during route validation, before binding or accessing state.
2. Pass the already-bound target and cached context to the route helper. Do not resolve a second target. A legacy-only match reports import-needed and never becomes executable implicitly.
3. Run the deterministic route helper:
   ```bash
   node "$AIVV_ROOT/tools/incident-lifecycle-route.mjs" --context "$storage_context_file" --target "<target>" --incident "<id>"
   node "$AIVV_ROOT/tools/incident-lifecycle-route.mjs" --context "$storage_context_file" --target "<target>" --problem "<id>"
   node "$AIVV_ROOT/tools/incident-lifecycle-route.mjs" --context "$storage_context_file" --target "<target>" --issue "<id>"
   node "$AIVV_ROOT/tools/incident-lifecycle-route.mjs" --context "$storage_context_file" --target "<target>" --github-issue "<url|owner/repo#N>"
   ```
4. If the helper exits non-zero, halt before Step 2 and surface its JSON `reason` and `detail`. State is kept per checkout: `lifecycle-target-missing` or `github-issue-mirror-missing` means there is no such record for this checkout in `state_dir`. It may be in another checkout's store, or nobody may have written one.
5. Bind `lifecycle_context = route.lifecycle_context` in session state and carry it unchanged into `session_changes.lifecycle_context` at the first fix-log write (Step 4.4).
6. Bind `FixSession.source` from `route.source_mode`:
   - `review-sourced` and `finding-sourced` → `FixSession.source = "review_id"` and `source_review_id = route.source_review_id`.
   - `investigation-only` → `FixSession.source = "conversation"` and do not claim review-sourced findings.
7. If `--review-id=<id>` was also supplied, it must equal `route.source_review_id` when the route has one; otherwise halt with `lifecycle-review-id-mismatch` before Step 2.
8. If `route.filter_finding_id` is present, collect the review log through the usual `--review-id` path and filter the finding list to that single finding even when `route.source_mode == "review-sourced"`. This prevents a lifecycle record linked to both `review_log` and `finding` from applying the whole review.
9. If `route.source_mode == "finding-sourced"`, require `route.filter_finding_id`; without it, halt with `lifecycle-finding-route-missing-filter`.
10. If `route.source_mode == "investigation-only"`, skip review-log finding collection and run Step 3 investigation over the lifecycle record context. The resulting fix log may include `lifecycle_context`, but it must not write `source: "review_id"` or nonempty `findings_addressed` unless a concrete review finding is later linked.

Lifecycle routing MUST NOT create `FixSession.source = "incident"`, `"problem"`, `"issue"`, or `"github_issue"`. Those values are selector types only; `lifecycle_context` is the side-channel that preserves selector provenance.

## Lifecycle write-back rules

When `lifecycle_context` is present, initialize `session_changes.lifecycle_context` before the first fix-log write. Before Step 3 investigation, load the lifecycle record named by `lifecycle_context.record_path` and pass a compact context summary to the investigator. Treat `rca_status: "not-started"` and `rca_status: "draft"` as investigation-first states; they are not fix-ready unless linked review findings already identify concrete changes.

Lifecycle write-back rules:
- Incident and problem RCA/prevention updates may write only schema-backed fields: `root_cause_analysis`, `incident_context`, `prevention_plan`, `rca_status`, `updated_at` when the record schema supports it, and `links`.
- Local issue workflow updates may write only schema-backed fields: `status`, `updated_at` when the record schema supports it, `links`, `closure_decision` when `status: "closed"`, `timeline`, and `sync.status`.
- Verifier failure reopens the investigation: move a local issue from `fix-implemented` back to `rca-pending`, set `rca_status: "draft"` on an incident or problem, and add a `fix_log` link to the failed fix log.
- The convergence cap writes a problem-level or architecture-level recommendation into the lifecycle record rather than looping silently.
- GitHub issues are written only by the sync helper, never with `gh` directly. It follows the saved `issue_sync_mode` and removes secrets, e-mail addresses and home folders from what it sends:
  ```bash
  node "$AIVV_ROOT/tools/incident-github-sync.mjs" plan --context "$storage_context_file" --issue "<issue-record>" --repo "<owner>/<repo>"
  node "$AIVV_ROOT/tools/incident-github-sync.mjs" render-body --issue "<issue-record>"
  ```
  When `plan` reports `requires_confirmation`, show the user the repository, the title and the rendered text, and ask. Only after they agree, run `apply` with the arguments of `plan` and `--confirm`. Never add `--confirm` on your own.
- After every lifecycle record write, validate the record:
  ```bash
  node "$AIVV_ROOT/tools/incident-state.mjs" validate --file "<record-file>" --state-dir "<state_dir>" --kind "<incident|problem|local-issue>"
  ```
