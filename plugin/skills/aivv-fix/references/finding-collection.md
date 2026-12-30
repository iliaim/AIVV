# Findings That Are Not in a Saved Review

For a task ID, a text in quotes, or a problem from this conversation. They go into `findings` of
`request.json`.

## Which Ones Count

- **A text in quotes**: that one problem. `source` is `literal`.
- **A task ID** such as `TASK-2026-0123`: the open problems in [the task file](#a-task-file). `source`
  is `task_file`.
- **No argument**: what the user asked to have fixed since the last `/aivv-fix` of this session. That is a
  report that something is wrong, an error message, or "also fix X". `source` is `conversation`. If the
  session has a saved AIVV review, its findings come through `review_id`, and these are added. If saving
  the review failed, take its findings from the answer that the user saw.

What you or another agent only noticed or postponed is not included, and neither is what the user called
done or fine. Name it in one line, so that the user can add it. If nothing is left, say so and stop: the
user can run `/aivv`, name a saved review with `--review-id`, name a task with open problems, or describe
the problem. A fix run that was interrupted in an earlier session is found through its review: `/aivv-view`
lists the reviews.

## Write the Findings Down

```json
{
  "source": "conversation",
  "source_argument": "Also fix the crash when the list is empty.",
  "goal": "Fix the crash of the task list.",
  "findings": [
    {
      "description": "save_task() crashes when the task list is empty.",
      "severity": "MAJOR",
      "category": "code-bug",
      "file": "src/tasks.js",
      "line": 42,
      "evidence": "TypeError: Cannot read properties of undefined (reading 'id')"
    }
  ]
}
```

- `description` says what is wrong so that somebody else can check it. `evidence` holds the user's words, the
  error message and the steps.
- `file` and `line` only if they are known. A problem that is not in a file can have
  `"scope_ref": {"kind": "process", "ref": "<what it is about>"}` instead.
- `category`: `code-bug`, `design-flaw`, `process-violation`, `documentation-gap`, `improvement`, or
  `clarification-needed` if you do not know what the user wants.
- `severity` measures the harm and not the tone. "A small thing, but the total is off by a cent" is about money.

| `severity` | When |
|---|---|
| `CRITICAL` | Severe harm that can really happen: data or money is lost, somebody can get in who should not, or the main use of the program fails. |
| `MAJOR` | Something that matters does not do what it should, or you cannot tell how bad it is. |
| `MINOR` | A real problem with a small effect. |
| `POLISH` | Nothing is wrong, but a change is worth it today. Say what for. |

## De-duplication

The same problem can be reported twice, by two reviewers or by a review and the user. Two findings are candidates if
they are in the same file within 10 lines of each other, have the same `scope_ref`, or have almost the same
description. That is not enough: read both. They are one finding only if one fix would solve both. If you are not
sure, keep both.

If a finding of the user is the same as one of the review, leave it out of `findings`, and add what the user said to
`known` of the other one at Step 3. If the user said that a finding of the review is fine as it is, leave it out with
`finding_ids`, say so, and offer to [write that down](wont-fix-registry-handlers.md#accept-a-finding).

## A Task File

Some projects keep a file for each task, with a list `review_tracking.open_issues`. Find the file the way the project
itself says. Each entry of the list is one finding. If the file or the list does not exist, say so and stop.

At Step 7, move each finding that was solved from `open_issues` to `resolved_issues`:

```text
F001 [CRITICAL]: Tasks are saved without a name. Root cause: older endpoints never moved to forms. Fixed: they read their input through forms now.
```

Write this like any other change: as an intent, with `F001-task` as its `id`, that is saved and checked before it is
written.
