# Step 4: Plan

Go through this page for each finding when its investigation is in the log. Write what you
decide into its entry in `decision_ledger`.

## 1. What the Verdict Means

- `fix-required`: go on below.
- `already-correct`: there is nothing to fix. Look at the evidence in the code yourself. If the
  finding was wrong, it ends as `false_positive`. If it was right and somebody has fixed it since,
  it ends as `closed`.
- `clarification-needed`: ask the user the question, and put the answer into `known`. If the cause
  is certain and only a choice was open, write the `fix_proposal` for it yourself and go on below.
  Otherwise the finding starts again at Step 3. Without an answer it ends as `deferred`.
- `wont-fix`: show the user what a fix would cost and what stays wrong without it. If the user
  accepts that, [write it down](wont-fix-registry-handlers.md#accept-a-finding). Otherwise plan
  the fix.

## 2. Is the Cause Certain Enough?

- **Confidence `high` or `medium`**: go on. The challenger at Step 4.5 looks for another cause.
- **Confidence `low`, and only the user can know** (`context-shaped`): ask the user the question
  in `confidence_gap`. Do not send another agent.
- **Confidence `low`, and more reading can find it** (`code-shaped`): run `prompt investigator`
  once more. It now shows the first result and asks another agent to judge it. If the second result
  is `high` or `medium`, it takes the place of the first. If not, show both to the user.

The user's answer settles the question. A `documentation-gap` with `unable-to-verify`, or
without `verification_evidence`, is not written: it needs the user, as for
[Branch E](execution-branches-b-to-f.md#branch-e-clarification-needed).

## 3. Look for Similar Places

If the answer has a `class_signature` or a `scope_search_seed`, run that pattern yourself. In a
Git checkout, then outside of one:

```bash
git -C "$P" grep -nE --untracked -e '<pattern>' -- .
cd "$P" && grep -rnE --exclude-dir=.git --exclude-dir=node_modules -e '<pattern>' .
```

- Exit code 1 means no match. 2 or higher means that the search failed and shows nothing.
- A `class_signature` must match the line of the finding itself. If it does not, it is the wrong
  pattern: correct it first.
- Every other match needs a verdict in `class_sibling_triage`. Judge the ones the investigator
  left out yourself, against the cause and not against the pattern.
- `confirmed`: fixed in this run too, unless a limit that the user set excludes it. It gets the ID
  `F001-cls1`, `F001-cls2` and so on (`F001-sib1` for a match of the seed) and entries of its own:
  `{"finding_id", "status": "proposed", "summary", "dry_run": false}` in `fix_plans`, and
  `{"finding_id", "category", "severity"}` in `decision_ledger`. A place from
  `left_open_by_an_earlier_run` keeps the ID that it has there. A place that the fix of the finding
  changes anyway, such as the second copy of a duplicate, needs neither.
- `ambiguous`: investigate it on its own, at most `ambiguous_escalation_cap` (default 3) for a
  finding.
- Fix at most `class_breadth_triage_cap` (default 10) places for a finding. All others share one
  entry in `fix_plans`, `F001-cls-overflow`. Its `summary` begins with "Left for the next run:" and
  names the places. It ends as `deferred`, so that the next run goes on with them. Name them to the
  user too. If the many places hold one decision, the design is the cause: see section 6.

## 4. How Certain Is the Fix?

`fix_confidence` starts at the investigator's `confidence`. It goes down one step for each of
these. Write down which ones apply in `confidence_reasons`.

- A path in `files_to_modify` matches `shared_interface_patterns` (default: `api/`, `auth/`,
  `middleware/`, `schemas?/`, `migrations?/`, `interfaces?/`, `public-api/`).
- `files_to_modify` names more than two files.
- It adds a check script, a CI or build gate or a hook. The reproduction test is none of these.
- The problem came back after an earlier fix.
- The design is the cause (section 6).

## 5. Ask or Go On

Defects (`code-bug`, `design-flaw`, `process-violation`, `documentation-gap`) are fixed without
another question when every check passes. For an `improvement` and for `clarification-needed`,
the user is asked. The setting `fix_apply_policy` changes this for each category: `auto`, `ask`
or `skip`.

Ask the user before going on, also with `auto`, if one of these is true:

- `fix_confidence` is not `high`.
- A mistake would do much harm: the fix touches security or sign-in, stored data or its schema, a
  migration, CI or the build, or a public API.
- The finding rests on a law or on a WCAG criterion of Level A or AA
  ([L1](polish-and-l1-source-policy.md) has the exact definition), unless `project_context` in the
  settings shows that the law does not apply here.
- There are several real solutions, or the fix works against the fix of another finding.
- A new document file is needed.
- An improvement is `invasive` or has no `effort`. Advise to leave it for later.

`skip` leaves a finding out at Step 2, before anybody investigates it, and says so. It cannot
leave out a finding that is `CRITICAL`, `MAJOR`, `fix-now` or `investigate-first`, that does harm
right now or that is L1: ask about those.

Ask once, for all findings together, and say for each one what you propose:

```text
## Fix Decisions Needed

| ID | Category | Why you decide | Proposed |
|----|----------|----------------|----------|
| F004 | improvement | improvements are not fixed without a yes | Remove the second date helper |
| F006 | design-flaw | changes the public API | Add the field and keep the old one |
```

The user can say yes, no or later for each finding, or choose another solution. Say with the
question what no means: the problem stays as it is, and later fixes leave it out
([write it down](wont-fix-registry-handlers.md#accept-a-finding)). Record the answers in
`user_decision`, and write another solution into `fix_proposal`: the challenger and the verifier
see both. Findings that nobody asks about go on meanwhile. A finding without an answer is not
fixed in this run and ends as `deferred`. If a later step changes what the user agreed to, ask
again about that finding.

## 6. When the Design Is the Cause

This is so if the investigator filled in `architectural_remediation_check`. Show the user the
immediate cause and the cause behind it, the local and the shared solution with what each one
leaves, your recommendation, and why it is more than a repair of the symptom. Go on only with the
user's choice, and record it in `architecture_decision_route`:

```json
{ "route": "architectural_apply_now", "selected_option_id": "shared-frame", "residual_class_risk": "none", "user_approved_architecture_route": true }
```

The other routes are `tactical_apply_now` for the local solution, `architectural_separate_effort`
and `decision_queue`. A local solution that removes the shared cause as well needs no choice
(`ordinary_route`). If you asked for the check and it is missing, or it has only one solution, ask
the investigator once more.

## 7. Show the Plan

For each finding: the cause and how certain it is, the fix and its files, the similar places, what
is left out of the scope (`deeper_cause_out_of_scope`), new prevention, and what earlier runs
changed in the same files (`earlier_repairs`). Two findings that share a cause or a file are
planned, challenged and written together. Then ask your questions, if there are any, and otherwise
go on without waiting. Name the findings that are fixed without a question.
