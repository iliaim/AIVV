# Step 4.4.5: Tests Before the Fix

Two things are run while the project is still as it was: its own tests, and a new test that fails
because of the problem.

## The Project's Tests

Find the command in the project's own instructions, its manifest or its CI. In a repository with
several packages, take the affected one. Run it before the first write of this run, and again after
the last one. A test that passed before and fails now is a regression. One that failed before is
not yours.

Step 5 puts it into `change_readiness.required_verification`, with the result from before the fix:

```json
{ "id": "project-tests", "kind": "command", "command_argv": ["npm", "test"], "required": true, "before": "42 passed, 1 failed: date.test.js" }
```

- If the tests take more than a few minutes, run those of the changed area and say so in the summary.
- If there is no command, or it cannot run here, say so in the summary and go on without the entry.
  This never stops a fix.
- A change that touches only documents needs this only if the project checks its documents.

## The Reproduction Test

Every `code-bug`, and every `design-flaw` that shows in behavior, gets a test that fails before the
fix and passes after it.

1. Write the smallest test that shows the problem, in the project's own test framework, as an intent
   like any other (`F001-test`). If an existing test or a command already shows it, use that and
   write nothing. For a problem that only a running program shows, use a browser test, a trace or a
   screenshot in the same way. A similar place gets a test of its own if the first one cannot fail
   because of it.
2. **Write early only when no user decision is pending:** a finding that waits for an answer from
   Step 4 is not touched. When the log that you saved last names the test's file in `files_created` or
   `files_modified`, and its [check](write-intents-and-prewrite-validation.md#save-and-check) said
   `pass`, write the test with your normal tool for editing files, and nothing else.
3. Run it, and record what happened in the finding's entry in `decision_ledger`:

```json
"red_run": { "status": "failed-right-reason", "test_intent_id": "F001-test", "command_argv": ["npm", "test", "--", "invoice"], "exit": 1, "output_excerpt": "expected 13.36, got 13.35" }
```

- **It fails because of the problem** (`failed-right-reason`): the check of the wrong behavior fails,
  and everything before it works. Go on to Step 4.5.
- **It fails for another reason** (`failed-wrong-reason`), such as an import, a syntax error or
  missing data: repair the test. That is no rework while the plan, the fix and the rest of the code
  stay as they are. Note each repair in `warnings`.
- **It passes** (`passed`): the test does not show the problem. That does not prove the finding wrong.
  If you can see what is wrong with the test, repair it. If it shows that the cause is another one,
  that is [rework](challenge-loop.md#rework). Otherwise stop with this finding, remove the test and
  report it as `needs_evidence`.

There is no test (`not-applicable`) for a document, a rule or a one-off process mistake, in a project
without any tests, or when a finding that is not `fix-now` or `investigate-first` would need a test
that costs much more than its fix. Say why in `output_excerpt`.

The test is taken back whenever its fix is not applied in this run:
[Take a Change Back](execution-branches.md#take-a-change-back).
