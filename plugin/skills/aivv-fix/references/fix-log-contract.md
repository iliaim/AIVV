# The Fix Log

`start` has written `$D/fix-log.json`. Each step adds what it decided, wrote or proved, and the
prompts for the other agents are built from it. Change it with your edit tool or with a short
script. Do not write it out again.

## When to Save

Save it with the three commands in
[Save and Check](write-intents-and-prewrite-validation.md#save-and-check):

1. **The plan**, at Step 4.4, before anything is written. A stopped run can then go on.
2. **Before the first change of the fix**, in Step 5. Name each file in `files_modified` or
   `files_created` before it is written.
3. **Before each rework**, with its new entry in `rework_retry_history`. The third command checks the
   exact changes, so leave it out while `write_intents` is empty.
4. **At the end**, with the first two of the three commands only: a finished log allows no writes.

A run in which nothing has to be written is saved only once, at the end.

`publish-fix-log` compares the log with the one that is saved. The scope, the source and the
target stay as they were, and at most one entry in `rework_retry_history` may be new. It prints
every problem with its field. A dry run saves nothing.

If the log cannot be saved, for example because a sandbox blocks the folder and the user does not
open it, the work is not lost: it is in `$D/fix-log.json`. Write nothing more into the project, show
the user the plan or the result, and name this file.

## What Each Step Adds

| Step | Field |
|---|---|
| 3 | the investigator's answer, in the finding's entry in `fix_plans` |
| 4 | `fix_confidence`, `confidence_reasons`, `user_decision` and `architecture_decision_route` in `decision_ledger`; an entry in `fix_plans` for each similar place |
| 4.4 | `write_intents` |
| 4.4.5 | `red_run` in `decision_ledger`; the test's path in `files_created` or `files_modified` |
| 4.5 | `challenge` in `decision_ledger` |
| 5 | `write_boundary_shown`, `change_readiness`, `files_modified`, `files_created`; after the write `changes_summary`, `objective_evidence` and `"status": "applied"` in `fix_plans` |
| 6 | `verification_cycles`, `objective_evidence` |
| 7 | `final_dispositions`, `findings_addressed`, `status`, `completed_at` |
| any | `rework_retry_history`; `warnings`, objects such as `{"code": "fix-undone", "finding_id": "F001", "ts": "…", "file": "src/invoice.js", "why": "…"}` |

New entries go at the end of a list, because reports show the last one.

## A Finished Log

These are the fields that Steps 5 to 7 add for a fixed finding:

**Schema**:

```json
{
  "schema_version": 2,
  "id": "2026-12-06T09-00-00-c3d4",
  "command": "aivv-fix",
  "status": "completed",
  "invoked_at": "2026-12-06T09:00:00Z",
  "completed_at": "2026-12-06T09:05:00Z",
  "target_project": "/path/to/project",
  "storage_context": {
    "instance_key": "<instance_key in the storage context file>",
    "target_project": "/path/to/project",
    "policy_target": "/path/to/project"
  },
  "source": "review_id",
  "source_review_id": "2026-12-06T08-00-00-a1b2",
  "source_review_relative_path": "review-2026-12-06T08-00-00-a1b2.json",
  "authorized_scope": {
    "source": "review_id",
    "goal": "Fix the missing input check that the review found.",
    "finding_ids": ["F001"],
    "included": ["F001: src/api/routes.py:45"],
    "excluded": [],
    "included_paths": ["src/api"],
    "excluded_paths": []
  },
  "cycle_count": 1,
  "rework_retry_count": 0,
  "max_rework_retries": 3,
  "rework_retry_history": [],
  "write_boundary_shown": true,
  "change_readiness": {
    "risk_tier": "medium",
    "affected_surfaces": ["code"],
    "approval_mode": "auto",
    "rollback_plan": "Swap the edits in write_intents and run the tests again.",
    "required_verification": [
      { "id": "reproduction-test", "kind": "command", "command_argv": ["pytest", "src/api/test_routes.py"], "required": true },
      { "id": "project-tests", "kind": "command", "command_argv": ["pytest"], "required": true, "before": "42 passed, 1 failed: test_date.py" }
    ],
    "generated_verification": { "present": false, "execution_allowed": false, "policy": "inspect-only" },
    "monitoring_plan": "None needed: the tests cover the change.",
    "go_no_go": "go"
  },
  "fix_plans": [
    { "finding_id": "F001", "status": "applied", "summary": "Check the input of /search.", "dry_run": false }
  ],
  "files_modified": ["src/api/routes.py"],
  "files_created": ["src/api/test_routes.py"],
  "changes_summary": [
    {
      "finding_id": "F001",
      "category": "code-bug",
      "file": "src/api/routes.py",
      "change": "/search checks its input with validate_input().",
      "root_cause": "Routes from before validate_input() were never moved to it.",
      "type": "code-edit",
      "fix_confidence": "high",
      "fix_outcome": "resolved"
    },
    {
      "finding_id": "F001",
      "category": "code-bug",
      "file": "src/api/test_routes.py",
      "change": "Added test_search_rejects_empty_query. It failed before the fix and passes after it.",
      "root_cause": "Routes from before validate_input() were never moved to it.",
      "type": "verification-method",
      "red_green_evidence": {
        "claim": "prevention",
        "pre_fix": { "command": "pytest src/api/test_routes.py", "command_argv": ["pytest", "src/api/test_routes.py"], "cwd": ".", "exit": 1, "outcome": "failed", "right_reason_failure": true },
        "post_fix": { "command": "pytest src/api/test_routes.py", "command_argv": ["pytest", "src/api/test_routes.py"], "cwd": ".", "exit": 0, "outcome": "passed" }
      }
    }
  ],
  "objective_evidence": [
    { "id": "E1", "finding_id": "F001", "kind": "test-output", "satisfies": ["reproduction-test"], "ref": "pytest src/api/test_routes.py", "outcome": "pass", "summary": "1 passed" },
    { "id": "E2", "finding_id": "F001", "kind": "test-output", "satisfies": ["project-tests"], "ref": "pytest", "outcome": "pass", "summary": "43 passed, 1 failed as before: test_date.py" },
    { "id": "E3", "finding_id": "F001", "kind": "verifier-result", "ref": "separate verifier", "outcome": "pass", "summary": "RESOLVED - implementation clean" }
  ],
  "verification_cycles": [
    { "finding_id": "F001", "status": "verified_resolved", "verifier": "separate verifier", "evidence": "Every route in src/api reads its input through validate_input()." }
  ],
  "final_dispositions": [
    { "finding_id": "F001", "disposition": "closed", "decided_by": "aivv-fix", "rationale": "The cause is gone, and the tests show it.", "evidence_refs": ["E1", "E2", "E3"], "reopen_trigger": "The symptom comes back." }
  ],
  "findings_addressed": ["F001"],
  "warnings": []
}
```

- `changes_summary[].type`: `code-edit`, `documentation`, `design-adr`, `process-rule`,
  `build-script`, `ci-gate` or `verification-method`. `red_green_evidence` belongs to a test. Its
  `claim` is `verification-only`, without `pre_fix`, if nobody saw the test fail for the right
  reason.
- `objective_evidence[].kind`: `test-output`, `command-output`, `grep`, `source-citation`,
  `runtime-evidence`, `schema-validation` or `verifier-result`. Its `outcome` is `pass`, `fail`,
  `refuted` (the finding is no problem) or `inconclusive`.
- `verification_cycles[].status`: `verified_resolved`, `verified_unresolved`, `needs_rework`,
  `skipped` or `error`.

## Results

At the end every selected finding has one entry in `final_dispositions`. So has every similar place
in `fix_plans` or `left_open_by_an_earlier_run`, also when it stays open. Without it, the next run
would take the finding for solved.

| `disposition` | When | It needs |
|---|---|---|
| `closed` | Fixed and proven, also if somebody fixed it before this run. | `evidence_refs` with `pass` and none with `fail`, so leave out what a failed attempt showed; if this run wrote the fix, `verified_resolved` as its last entry in `verification_cycles`; together the closed findings prove each required check once |
| `closed_with_residual_risk` | Fixed, and the user or the plan accepts what remains. | evidence, the same last entry in `verification_cycles`, `residual_risk`, `decided_by` |
| `false_positive` | The finding was wrong. | evidence with the outcome `refuted` |
| `needs_rework` | The fix did not hold, or no plan did. | `rationale`: what is known |
| `needs_evidence` | Nobody can tell yet. | `rationale`: what is missing |
| `deferred` | The user decides later or did not answer, or the setting `skip` leaves it out. | `rationale`, `reopen_trigger` |
| `accepted_risk` | The user leaves it as it is. | `decided_by: "user"`, `rationale` |

`findings_addressed` lists the findings with a change that is still in the project, each with an
entry in `changes_summary`. The run is `completed` when every selected finding has a result. It is
`failed` only if a change that does not hold is still in the project, or if it could not go on.

A `completed` or `failed` log takes one more kind of change: a decision, made later, on a finding
that is `deferred` or `needs_evidence`. Change its entry in place: the new `disposition`,
`decided_by`, `rationale`, `decided_at`, and in `supersedes` an exact copy of the old entry. Add new
evidence at the end of `objective_evidence`: a finding is closed later only by evidence that is new.
Leave everything else as it is. If the user leaves the finding as it is, also
[write that down](wont-fix-registry-handlers.md#accept-a-finding) for later reviews.

## Take Up a Run Again

For `unfinished_runs`, or when your own run was interrupted or its log was lost from view. Run the
first block of Step 1 again if you have lost `D`. Then copy the saved log into it:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" read --context "$D/context.json" --area state --relative "fix-<id>.json" > "$D/fix-log.json"
```

For an unfinished run of somebody else or of an earlier session, first show the user when it began
and which files it names, and ask: go on with it, start again, or drop it. It may still be running
in another window.

- **Go on.** Keep its ID, scope and count of rework. Continue at the first step whose result is not
  in the log; do not repeat an investigation or a challenge that is there. For each intent look into
  the file: if the old text is there, it was not written; if the new text is there, it was. If both are,
  because one contains the other, the longer one counts. If neither is, somebody changed the file, and
  the plan has to be made again. Run the project's tests once more before you rely on an earlier result.
- **Start again** or **drop it.** [Take back](execution-branches.md#take-a-change-back) what the run
  wrote and nobody finished, first of all a test without its fix. Set `status` to `abandoned` and
  `completed_at`, and save it with the first two of the three commands. A new start is a new run.

If a log from an older version cannot be saved, change nothing in it but `status`, `completed_at` and
`warnings`. A run that `/aivv` closed because it was older than seven days (`reaped-stale` in
`warnings`) can go on too: set `status` back to `in-progress` and remove that warning.
