# Calibration Records

AIVV writes down one line for each review, and one for each thing that turned out later,
for example that a finding was wrong. [`/aivv-calibrate`](../../skills/aivv-calibrate/SKILL.md)
shows from these lines how reliable the reviews in one project are. The lines stay on this
computer, outside the project.

## Where They Are

```text
<calibration_dir>/
  general/<id>.jsonl    one file for each lens and run; <id> is the ID of the review or the fix
  sec/<id>.jsonl
  code.jsonl            from an older version: still read, never written
```

[target-resolution.md](../target-resolution.md) says where `<calibration_dir>` is. Write only
with the command in [self-calibration.md](../../skills/aivv/references/self-calibration.md#where),
which keeps two runs from writing at the same time.

## What a Line Says

Each line is one JSON object with `lens`, `kind`, `ts` (the time in UTC, such as
`2026-12-06T08:01:00Z`) and the fields of its kind. [The schema](../schemas/calibration.json)
has them all.

| `kind` | What happened |
|---|---|
| `review_meta` | A review was saved, also one without findings. There is one line for each lens, and `findings_produced` counts the findings of that lens. |
| `false_positive` | A finding was wrong. |
| `true_positive` | A finding was a real problem. This is written only when the user says so. |
| `false_negative` | A review missed a problem. |
| `fix_introduced_bug` | A fix broke something else. |
| `recurring_class_missed` | The same mistake was at a place that an earlier fix left out. |
| `challenger_caught_issue` | The challenger stopped a plan, and the corrected fix holds. |
| `challenger_false_positive` | The user went on against a concern of the challenger, and the fix holds. |
| `challenge_budget_exhausted` | Findings were left over at the limit of challenges. |
| `pre_write_validator_caught` | The check before a write found broken JSON or shell code. |
| `bad_fix`, `pre_write_validator_false_positive`, `pre_write_unsupported_shape`, `manual_bypass_approved`, `auto_deferred_at_cap` | Only in older records. |

If two reviewers of one lens reported the finding, the kind is `dual_false_positive` or
`dual_true_positive`. If more did, it is `n_way_false_positive` or
`n_way_true_positive_agreement`. Older records can add words to these four, as in
`dual_true_positive_on_login`. That changes nothing.

A line about a finding can also have:

- `rule_id`: the rule that the finding named, such as `A11Y-2.4.11`.
- `impact_tier` and `likelihood`, from a review with the severity model `impact_likelihood`.
- `manifestation`: whether the problem really happened (`observed`), did not happen so far
  (`not_observed`), or nobody knows (`unknown`).
- `value` and `effort` of an improvement.

In older records, severities can be in small letters, and a review with several lenses can
have its total of all lenses in each `findings_produced`.

## What `/aivv-calibrate` Reports

- **Reviews**: how many there were, and how many findings they had on average.
- **Rejected findings**: how many of all findings were wrong. This is the number to watch,
  because it is written down as it happens.
- **Judged findings**: how many of those that were judged were real. There is a rate from five
  judged findings on, and only if at least one was confirmed.
- **Problems that really happened**: how often, for each likelihood that a reviewer gave. A
  rate needs 10 records. `CERTAIN` should be at least 70%, `PROBABLE` at least 50%, `POSSIBLE`
  between 20% and 80%, and `UNLIKELY` at most 40%.

The records are few, and they come from people who chose to react. Take the numbers as a hint.
Never raise or lower a severity because of them without looking.

## Questions of Your Own

```bash
cd "<calibration_dir>"
records() { cat "./$1.jsonl" "./$1"/*.jsonl 2>/dev/null; }

records general | jq -s '.'                                            # everything
records general | tail -n 20 | jq '.'                                  # the last 20
records general | jq -c --arg since 2026-01-01 'select(.ts >= $since)' # since a date (UTC)
```

Which rules are often wrong? Worst first:

```bash
records general | jq -s '
  map(select(.kind | test("^(dual_|n_way_)?(false|true)_positive($|_)")))
  | group_by(.rule_id // "none")
  | map({rule_id: (.[0].rule_id // "none"), judged: length, rejected: (map(select(.kind | test("false_positive"))) | length)})
  | sort_by(-.rejected / .judged)'
```

Look at a rule again when more than 30% of at least 10 judged findings were wrong. If none of
its findings was ever confirmed, that only means that nobody said so.

## Does a Second Lens Pay Off?

Review the same work twice with the same number of reviewers, for example with
`/aivv 2 --lens=code` and with `/aivv 2 --lens=code,sec`. Read both results and compare what
they say. Do not compare the `fingerprint`: it depends on the words, so two reviewers who
found the same problem have different ones.

Decide for each problem that only the second review found whether it is real. Do that with at
least three different changes. The second lens pays off if it keeps finding real problems of
its own kind. If what it adds is mostly wrong, or the same in other words, stay with one.
