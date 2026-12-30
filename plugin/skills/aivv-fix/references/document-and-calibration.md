# Step 7: Finish

## Save the Results

Fill in `final_dispositions`, `findings_addressed`, `status` and `completed_at` as
[Results](fix-log-contract.md#results) says. Then save the log for the last time:

```bash
node "$AIVV_ROOT/tools/aivv-fix-records.mjs" fill "$D/context.json" "$D/fix-log.json" &&
  node "$AIVV_ROOT/tools/storage-paths.mjs" publish-fix-log --context "$D/context.json" --source "$D/fix-log.json"
```

If the findings came from a task file, first write the results into it, as
[finding-collection.md](finding-collection.md#a-task-file) says. If the run was started for an incident, a problem or an
issue, update its record as [lifecycle-route.md](lifecycle-route.md#lifecycle-write-back-rules) says.

## Link the Review to This Run

If `source` in the log is `review_id`, write the ID of this run into the review:

```bash
R="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1])).source_review_relative_path' "$D/fix-log.json")"
node "$AIVV_ROOT/tools/storage-paths.mjs" read --context "$D/context.json" --area state --relative "$R" > "$D/review.json" &&
  node -e 'const fs = require("fs"), [review, log] = process.argv.slice(1), read = (file) => JSON.parse(fs.readFileSync(file));
    fs.writeFileSync(review, JSON.stringify({ ...read(review), fix_invocation_id: read(log).id }))' "$D/review.json" "$D/fix-log.json" &&
  node "$AIVV_ROOT/tools/storage-paths.mjs" backfill-review --context "$D/context.json" --relative "$R" --source "$D/review.json"
```

`existing-fix-link-conflict` means that an earlier run is already linked. That is fine. Name any other error
in the summary. It does not change the fix or its log.

## Write the Report

If the run has a source review and the setting `post_review_html_viewer` is on (the default), run the command in
[the page of `/aivv`](../../aivv/references/viewer-hook.md) with `source_review_id` as `$review_id` and `$D/context.json`
as `$storage_context_file`. It writes the report of the review again, now with what became of its findings. That page also
says how to show and open it.

## Calibration

`/aivv-calibrate` learns from these records how reliable reviews are. Most runs have nothing to record. Write a
line only for what happened:

| What happened | `kind` and its fields |
|---|---|
| A finding of a review was wrong. | `false_positive`: `finding`, `severity`, `evidence` |
| The challenger stopped a plan, and the corrected fix holds. | `challenger_caught_issue`: `finding_id`, `challenger_verdict`, `concern_kind`, `fix_revised: true` |
| The user went on against a concern, and the fix holds. | `challenger_false_positive`: `finding_id`, `concern_kind`, `user_override_reason` |
| Findings were left over at the limit of challenges. | `challenge_budget_exhausted`: `invocation_id`, `max_challenges`, `batches_skipped` |
| Step 5.4 found broken JSON or shell code in a change. | `pre_write_validator_caught`: `finding_id`, `validator_check` (`jq-parses`, `shell-syntax-valid` or `schema-coherence`), `would_have_been_n_class` with what was broken |
| A fix of an earlier run or attempt broke something. | `fix_introduced_bug`: `original_fix_finding_id`, `regression_summary`, `caught_by_round`, `predecessor_review_id` |
| The same mistake was at a place that an earlier fix left out. | `recurring_class_missed`: `finding_id`, `class_signature`, `sibling_locations` |

Every line also has `lens`, `kind` and `ts`, the time in UTC with a `Z`. The `lens` is the one of the finding, then the
one of its review, then `code`. Write the lines of one lens like this:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$D/context.json" --area calibration \
  --relative "<lens>/<ID of this run>.jsonl" --source "<file with the new lines>" --append
```

## Tell the User

```text
## Resolution Summary

| ID | Severity | Finding | Status | Root cause | Fix | Prevention |
|----|----------|---------|--------|------------|-----|------------|
| F001 | MAJOR | Invoice total is one cent too low | Fixed | Tax was rounded for each line | Round the sum once | none needed |
```

- One row for every finding that was selected, with what became of it. Then name what was left out and why.
- Below it: the changed files, the tests with their result before and after the fix, the similar places, and how many
  attempts were needed.
- Say plainly what was not checked: tests that do not exist or did not run, code that no tool could check, a check by
  the same agent.
- Name what the user has to do or decide, and what lies outside the scope.
- Give the link to the report, and the name of the fix log.
