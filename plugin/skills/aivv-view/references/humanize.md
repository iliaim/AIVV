# The Words and States That People See

`scripts/humanize.jq` adds readable text to the `--json` output. The terminal views and
the HTML pages take their words from it, so change a word in that file, not in a view.
Other programs can use it too:

```bash
scripts="$AIVV_ROOT/skills/aivv-view/scripts"
bash "$scripts/view.sh" <review-id> --json | jq -L "$scripts" 'include "humanize"; humanize'
```

The recorded values stay as they are. A value without a word of its own is shown as it
was recorded. Times are in the time zone of the computer that runs the command.

## Added Fields

| Where | Fields |
|---|---|
| top level | `notices`: the sentences under "Heads up". `loader_warnings_anomalous`: the [warnings](loader-warnings.md) among them, with `sentence` and `count` |
| `review_meta` | `lens_label`, `review_mode_label`, `ran_at_label`, `duration_label`, `left_out_label` (what the user left out of the review), `in_words` (a list: what each reviewer wrote, with `by` if there are several reviewers), `based_on` (a list: what the reviewers used, checked and did not check), `unfinished_sentence` (why the findings can be incomplete, or `null`) |
| `provider_trust` | `provider_trust_label` |
| `reviewer_roster[]` | `lens_label` |
| `findings[]` | `evidence_state`, `status_label`, `place_label`, `severity_class`, `severity_desc`, `impact_tier_label`, `likelihood_label`, `value_label`, `effort_label`, `reported_by_label`, `agreement_label`, `multi_model_agreement_label`, `next_step_label`, `decision_label`, `wont_fix_label`, `runtime_evidence_label`, `confidence_label` (only for `LOW`), `fix_plan_status_label`, `verification_cycle_status_label` |
| `findings[].evidence[]` | `kind_label` |
| `findings[].sub_findings[]` | `evidence_state`, `status_label` |
| `lifecycle.incidents[]` | `status_label`, `severity_label`, `rca_status_label`, `closure_profile_label` |
| `lifecycle.problems[]` | `status_label`, `rca_status_label` |
| `lifecycle.issues[]` | `status_label`, `sync_status_label` |

## State of a Finding

`evidence_state` is what the records prove. The first of these that was recorded
decides:

1. the final decision, `resolution.final_disposition.disposition`
2. the outcome of the fix, `resolution.fix_outcome`
3. the check of the fix, `verification_cycle.status`
4. whether a fix session lists the finding as addressed

A decision that leaves the finding open (`deferred`, `needs_evidence`, `needs_rework`) gives way to a
later one of the user to leave the problem as it is (`wont_fix`).

The status of the whole fix session does not prove that one finding is fixed.

| State | Shown as | When |
|---|---|---|
| `no_fix_session` | No fix session yet | No fix log names the review. |
| `fix_unjoinable` | Fix log not found | The review names a fix session, but no fix log names the review. |
| `open` | Open | There is a fix session, but it did not address the finding, also with the decision `needs_evidence`. Or the decision is `needs_rework` or `reopened`, the outcome is `regression-introduced`, `escalated` or `abandoned`, or the check is `verified_unresolved` or `needs_rework`. |
| `addressed_unverified` | Addressed, not verified | A fix session lists the finding, but nothing proves the fix, also with the decision `needs_evidence`. |
| `verified_resolved` | Verified resolved | The decision is `closed` or `closed_with_residual_risk`, the outcome is `resolved` or `verifier-pass-with-residual-warning`, or the check is `verified_resolved`. |
| `deferred` | Deferred | The decision is `deferred`, or the finding is in `findings_deferred`, or the whole fix session was deferred, or an old review says so itself. |
| `wont_fix` | Won't fix | The decision is `accepted_risk` or `false_positive`, or the finding is in `findings_wont_fix`. Or it was dismissed, and no fix session has worked on it since. |
| `legacy_fixed_claim` | Marked fixed, no fix log | An old review says so itself, and nothing proves it. |

`status_label` can say it more exactly, for example "Open, the fix broke something" or
"Resolved, some risk remains".

Only `verified_resolved` and `wont_fix` are settled. In every other state the finding
waits for a decision or a fix, and the review needs attention. A review that did not
finish needs it too.
