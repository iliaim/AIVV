# Calibration Records

`/aivv-calibrate` shows from these records how often reviews find something and how often
they are right. Step 8 of [native-solo.md](native-solo.md) writes the one for a plain
review. Never ask the user anything for a record.

## Where

`<calibration_dir>/<lens>/<review-id>.jsonl`: one file for each lens of a review, with one
JSON object on each line. `<calibration_dir>` is outside the project. Write new lines only
like this:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$D/context.json" --area calibration \
  --relative "<lens>/<review-id>.jsonl" --source "<file with the new lines>" --append
```

A finding belongs to the lens in its `lens`, or to the first one there. Without `lens`, it
belongs to the lens of the review.

## `review_meta`

One line for each lens of every saved review, also if it found nothing:

```json
{"lens":"sec","kind":"review_meta","findings_produced":2,"reviewers":4,"review_id":"2026-12-06T08-00-00-a1b2","ts":"2026-12-06T08:01:00Z"}
```

- `findings_produced`: the saved findings that belong to this lens.
- `reviewers`: all reviewers of the review.

`/aivv-fix` writes none for a review that has one.

## Outcomes

If the user later says that a finding was right or wrong, or that a review missed
something, add a line. [The calibration README](../../../.aivv/calibration/README.md) has
the fields.

| What the user says | `kind` |
|---|---|
| The finding is wrong | `false_positive` |
| It is wrong, and several reviewers of one lens reported it | `dual_false_positive` for two, `n_way_false_positive` for more |
| It was a real problem | `true_positive`, `dual_true_positive` or `n_way_true_positive_agreement` |
| The review missed a problem | `false_negative`, with `bug` and `category` |

For a finding that several lenses reported, use `false_positive` or `true_positive`. Copy
`finding` (its description), `severity` in capitals and, if the finding has them, `rule_id`,
`impact_tier` and `likelihood`. With a `likelihood`, add as `manifestation` whether the
problem really happened: `observed`, `not_observed` or `unknown`. If the user accepts all
findings without a word, write nothing.
