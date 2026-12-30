# Step 5: Write the Fix

Only findings with an approved plan get here. Remove the intents of all others from
`write_intents`, and [take back](#take-a-change-back) their tests.

## 1. Readiness

Fill in `change_readiness` once for the run, as in the
[example](fix-log-contract.md#a-finished-log):

- `risk_tier`: how much harm the riskiest of the fixes does if it is wrong. It is `high` for
  everything that Step 4 asks about because of the harm. `affected_surfaces`: in your own words, such
  as `code` or `documentation`.
- `approval_mode`: `auto` if the user did not have to be asked about any of the fixes, otherwise
  `user-confirmed`. `risk_tier: "high"` must not use `approval_mode: "auto"`.
- `required_verification`: every check that has to pass, and at least one. These are the reproduction
  test, the [project's tests](red-green-gate.md#the-projects-tests) with their result `before`, and for a
  document a command that shows that its text is true. If there is none of these, use a command that shows
  the fix at work.
- `generated_verification`: `present` is `true` only if a fix adds a check script, a CI or build
  gate or a hook. The reproduction test is none of these. If Step 5.7 will run it, `execution_allowed` is
  `true` and `policy` is `existing-step-5.7-enabled`.
- `rollback_plan`: how to take the fix back. `monitoring_plan`: what will show that it holds.
- `go_no_go`: `go`. If a fix cannot be taken back, ask the user before you write this.

## Step 5.4: Save and Check

Set `write_boundary_shown` to `true`. Name every file of the fixes in `files_modified` or
`files_created`. Then run the three commands of
[Save and Check](write-intents-and-prewrite-validation.md#save-and-check), and write only after
`"status": "pass"`.

If the check halts now because an `old_string` is not in the file, or if you do not find it when you
write, somebody else changed the file. Look at the change: the plan may still hold with new bytes, or it
may not. Both are [rework](challenge-loop.md#rework) with the gate `stale-intent`, and new bytes are
challenged again.

## 2. Write

Write with your normal tool for editing files, exactly the bytes of the intents and in their order.
Start with the most harmful finding. If you notice that something is missing in the plan, do not add
it: that is rework with the gate `pre-write`.

## 3. Test

1. Run the reproduction test after each fix. After the last one, run the
   [project's tests](red-green-gate.md#the-projects-tests) and compare them with the result from
   before.
2. Record each result in `objective_evidence`, and name in `satisfies` the checks that it proves.
3. Add an entry to `changes_summary` for each finding and file, and set the `status` of its plan to
   `applied`. The entry of a test has its `red_green_evidence`.

If a test fails, go to [When a Fix Does Not Hold](#when-a-fix-does-not-hold). If all pass, go on to
Step 6.

**Step 5.7: Run New Check Scripts.** Only if the setting `enable_step_57_execution` is on (the default is
off), or the request has `--enable-step-57-execution`, read
[mechanical-verification-checks.md](mechanical-verification-checks.md). Otherwise a new check script,
gate or hook is not run by this workflow. Say so in the summary.

## When a Fix Does Not Hold

This is so when the reproduction test still fails, when a test of the project fails that passed before,
when the verifier shows that the problem is still there or that the fix broke
[something at least as bad](verifier-dispatch.md#2-what-the-answer-means), or when the user refuses the fix.

1. Take the fix back, its last change first. Keep the reproduction test if another attempt follows, and
   take it back otherwise.
2. **Try once more** if the failure showed something new and there is room for
   [rework](challenge-loop.md#rework), with [a new plan](challenge-loop.md#a-new-plan). The gate is
   `red-green` if the reproduction test still fails, and `verification` otherwise.
3. **Otherwise** the finding ends as `needs_rework`. Tell the user what was tried, what it showed, and
   where you would look next.

## Take a Change Back

A change is taken back only while the file still holds exactly what this run wrote there. The check finds
that out:

1. Add its reverse at the end of `write_intents`: `-undo` after the `id`, `old_string` and `new_string`
   swapped, and the edits in reverse order. For a file that this run created, it is an `edit` with the whole
   content as `old_string` and an empty `new_string`.
2. Save and check. On `pass`, write the reverse. Delete the file if this run created it and it is empty now.
3. On `halt`, look at the place. If only a later change of this run is in the way, take the reverse from
   the text that is there now, and check again. If somebody else changed it, leave it as it is and tell the
   user.
4. Remove the intent and its reverse. If the change is gone, also remove its entry in `changes_summary`, and
   its file from `files_modified` or `files_created` unless another change of this run is in it. If it is
   still there, keep the entry with the `fix_outcome` `abandoned`. If the run gives up this finding and fixes
   another one, also remove the checks that were only for this one from `required_verification`.
5. Add a warning with the `code` `fix-undone` or `fix-left-in-place`, the finding, the file and the reason.
