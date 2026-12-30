# Lifecycle selectors: routing and write-back

These options continue work on an incident, problem or issue record that is already in AIVV's state folder. AIVV has no command that creates one; a record is a JSON file written to its [schema](../../../.aivv/schemas/README.md).

Read only when `--incident`, `--problem`, `--issue`, or `--github-issue` was extracted (Step 1), and again before any lifecycle write-back (Step 7). Flag syntax is in [fix-flags.md](fix-flags.md).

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
5. Put its `lifecycle_context` into `request.json`, unchanged. `start` writes it into the fix log.
6. If `source_mode` is `review-sourced` or `finding-sourced`, its `source_review_id` is the `review_id` in `request.json`. If `--review-id=<id>` was given too and is another one, halt with `lifecycle-review-id-mismatch` before Step 2.
7. If there is a `filter_finding_id`, put only that one into `finding_ids`, also with `review-sourced`: a record that is linked to a review and to one of its findings does not ask for the whole review. `finding-sourced` without it: halt with `lifecycle-finding-route-missing-filter`.
8. If `source_mode` is `investigation-only`, there is no review. Describe the problem of the record in `findings`, as in [finding-collection.md](finding-collection.md#write-the-findings-down).

## Lifecycle write-back rules

Before Step 3, read the record that `lifecycle_context.record_path` names, and put what helps to understand the problem into `known`. Treat `rca_status: "not-started"` and `rca_status: "draft"` as investigation-first states; they are not fix-ready unless linked review findings already identify concrete changes.

Lifecycle write-back rules:
- Incident and problem RCA/prevention updates may write only schema-backed fields: `root_cause_analysis`, `incident_context`, `prevention_plan`, `rca_status` and `links`.
- Local issue workflow updates may write only schema-backed fields: `status`, `links`, `closure_decision` when `status: "closed"`, `timeline`, and `sync.status`.
- Verifier failure reopens the investigation: move a local issue from `fix-implemented` back to `rca-pending`, set `rca_status: "draft"` on an incident or problem, and add a `fix_log` link to the failed fix log.
- When the run stops because the limit for rework is reached, write what you recommend for the problem as a whole into `prevention_plan`.
- GitHub issues are written only by the sync helper, never with `gh` directly. It follows the saved `issue_sync_mode` and removes secrets, e-mail addresses and home folders from what it sends:
  ```bash
  node "$AIVV_ROOT/tools/incident-github-sync.mjs" plan --context "$storage_context_file" --issue "<issue-record>" --repo "<owner>/<repo>"
  node "$AIVV_ROOT/tools/incident-github-sync.mjs" render-body --issue "<issue-record>"
  ```
  When `plan` reports `requires_confirmation`, show the user the repository, the title and the rendered text, and ask. Only after they agree, run `apply` with the arguments of `plan` and `--confirm`. Never add `--confirm` on your own. When it is blocked with `sensitive-confirmation-required`, the repository is public and the record holds private evidence. Ask about exactly that, and only after a separate yes add `--confirm-sensitive` to both commands.
- After every lifecycle record write, validate the record:
  ```bash
  node "$AIVV_ROOT/tools/incident-state.mjs" validate --file "<record-file>" --state-dir "<state_dir>" --kind "<incident|problem|local-issue>"
  ```
