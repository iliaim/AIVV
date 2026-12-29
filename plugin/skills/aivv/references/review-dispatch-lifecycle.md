# Starting and Ending Reviewers

What [native-solo.md](native-solo.md) leaves out. Other pages call the ways to run a
review Case A to D: one reviewer, several, none, and reviewers of other providers
([multi-model-dispatch.md](multi-model-dispatch.md)).

## Case A: N = 1

One separate reviewer: the plain review. If you keep a list of the agents you started:
Set `output_consumed:true` when the result is integrated, that is, when `stage` has
accepted the answer. End the reviewer after the publication attempt, including on halt.

## Case B: N >= 2

Several separate reviewers. [review-shape-resolution.md](review-shape-resolution.md)
says how many there are and which lens each one has. The rest is the plain review with
these differences.

**Request.** Give the result as `method`, for example
`{"lenses": ["general", "sec"], "reviewer_count": 4}` for two reviewers of each lens.

**Tasks.** `prepare` prints the `reviewers` with their labels and lenses, and one task
in which `LABEL` and `LENS` stand for them. Give each reviewer that task with its own
label and lens filled in and nothing else changed. Start them together if your host
can. One after the other is slower, but just as independent, as long as no reviewer
sees the answer of another. Keep a list of label, agent and whether you have read the
answer.

**Answers.** Write each answer to its own file. Write `answers.json` next to them:

```json
{ "answers": { "general": "general.md", "sec": "sec.md" } }
```

Run `parse`, which takes the first four values of `stage`:

```bash
node "$AIVV_ROOT/tools/stage-native-solo-review.mjs" parse "$D/context.json" "$D/prepared.json" \
  "<prepared_sha256>" "$D/answers.json"
```

It prints each finding in one line. Decide which of them describe the same problem.
Two findings in the same file and on close lines are candidates: read both, and join
them only if one fix would solve both
([the full rule](../../aivv-fix/references/finding-collection.md#de-duplication)). Add
your decision to `answers.json`, with `[]` when no two are the same:

```json
{
  "answers": { "general": "general.md", "sec": "sec.md" },
  "same": [["general:F001", "sec:F002"]]
}
```

**Save.** Run `stage` and `publish-review` as in the plain review, with
`answers.json` in the place of `answer.md`. `stage` keeps the version with the highest
severity, adds the evidence of the others, numbers the findings again and records who
found what. `reported_by` names the reviewers behind each finding.

Every reviewer may correct its own answer once. If one still has no usable answer,
leave it out of `answers.json`: the record then says which one is missing. Show the
user what it wrote. If none has a usable answer, nothing is saved.

**Show.** Use [consensus-output-templates.md](consensus-output-templates.md).

**Finish.** Write one calibration record for each lens, with the number of findings
that name this lens first and the number of all reviewers. End only reviewers that
this run started, before a fix begins, and say so if one could not be ended.

## Case C: No Separate Reviewer

Use this only when no reviewer can be started: the host has no such tool or cannot
keep it apart from this conversation, the limit for agents is reached, or the
reviewer's file is missing or broken. A slow or failed review is not such a case.

Add this to the request and run `prepare` again with a new name for the prepared file:

```json
{
  "method": { "review_mode": "same_agent_review" },
  "capability_degradations": ["SAME_AGENT_REVIEW: <reason>"]
}
```

Then do the printed task yourself, once. Do not repeat it to look like several
reviewers. Write your answer in the same format to `answer.md`, save and show it as
usual, and begin the result with:

```text
⚠ This is a self-check, not an independent review: <reason>.
  The session that did the work also reviewed it and can overlook its own mistakes.
```

## Codex

If you do not see `spawn_agent` and `wait_agent`, that does not mean they are missing:

1. Look for them with `tool_search`:
   `multi-agent subagent dispatch codex agents spawn_agent wait_agent close_agent`.
2. Check that `aivv-reviewer.toml` is in `<codex-home>/agents/` or in
   `<target>/.codex/agents/`.

With both, start the reviewer as usual. Without `close_agent`, tell the user that the
finished reviewer stays open. For the names of models and reasoning levels, see the
[Codex adapter](../../../.aivv/platform-adapters/codex.md#native-model-and-reasoning-labels).

The user's `/aivv` or `$aivv` is permission to start read-only reviewers. If Codex
still refuses, ask the user once. If that does not help, stop with
`codex-subagent-delegation-blocked`: do not review the work yourself, and save
nothing.
