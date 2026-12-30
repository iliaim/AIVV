## Your Answer

Your last message is the whole answer. Write it for someone who was not there. If your prompt asks for another form, such as one JSON object, use that form and fill in the same fields.

**If you could not read the work**, say in plain text what stopped you, and send no block. That is not a review without findings.

**If you have nothing to report**, the whole answer is this one block, without a heading or other text:

```jsonl
{"clean":true,"summary":"The totals are right, and nothing simpler would do.","checked":["src/totals.js, all three callers"],"not_checked":["The import job: its data is not in this project"]}
```

The user reads `summary`: in one to three sentences the answer to their question, or what you found, whether the approach is right, and which goal you assumed if nobody stated one. `checked` names what you read or ran. `not_checked` names what you could not check, or is empty. An answer that names nothing in `checked` counts as no review.

**If you have something to report**, write the review first. Begin with the result, or with the answer to the question, in one or two sentences. Then give the problems, worst first: where it is, what happens and when, why it matters, and the smallest change that fixes it. Then say what is sound, whether this is the right approach and the simplest one that works, and what you could not check. Leave out how you worked.

After the text, repeat each problem as one JSON object for the tools:

- Every field in the example below is required, except `line`. For a problem without a file, write `"scope_ref":{"kind":"session","ref":"what it is about"}` instead of `file` and `line`. Its `kind` is `process`, `session`, `artifact`, `user-journey` or `project`.
- `severity`: `CRITICAL`, `MAJOR`, `MINOR` or `POLISH`. `confidence`: `HIGH`, `MEDIUM` or `LOW`.
- `category`: `code-bug`, `design-flaw`, `process-violation`, `documentation-gap`, `clarification-needed` or `improvement`.
- `evidence`: what you saw. Copy a quote exactly and give its file and line in `ref`. `kind` is `internal-repo` for the project's own files, otherwise `websearch`, `webfetch`, `runtime`, `command`, `state-log`, `thread`, `unverified` or `unverifiable`. Never guess a quote, a line or a source.
- `recommended_next_step`: `fix-now` for a real problem with a clear fix; `investigate-first` when the cause or the fix is unclear; `document` when words are the fix; `defer-with-rationale` when it can wait, and always for an invasive improvement; `accept-risk` for a known trade-off worth keeping.
- `effort` (`trivial`, `moderate` or `invasive`) is required for `POLISH` and for `improvement`.
- Optional: `rule_id` for a standards rule you have read; `grounded_by` for the sources behind a claim, a list of `{"source_type":"webfetch","source_ref":"https://…","excerpt":"…"}` with `source_type` one of `websearch`, `webfetch`, `context7`, `runtime`, `unverified`, `unverifiable` or `internal-repo`; `"devils_advocate":true` for a problem found by questioning the assumptions. Under the severity model `impact_likelihood`, add `impact_tier` (`CATASTROPHIC`, `SEVERE`, `MODERATE`, `NEGLIGIBLE`) and `likelihood` (`CERTAIN`, `PROBABLE`, `POSSIBLE`, `UNLIKELY`). An improvement can have a `value` (`high`, `medium`, `low`).

End with this heading and one block, one object per line:

## Findings (machine-readable)

```jsonl
{"id":"F001","severity":"MAJOR","confidence":"HIGH","category":"code-bug","file":"src/totals.js","line":12,"summary":"The total leaves out the last item","evidence":[{"kind":"internal-repo","ref":"src/totals.js:12","excerpt":"i < items.length - 1"}],"impact":"Every total is too low by the last item.","severity_rationale":"Ordinary lists give a wrong total.","recommended_next_step":"fix-now","verification_path":"Check the total of a list with one item.","proportional_remediation":{"present_problem":"The loop stops one item early.","simplest_viable_correction":"Loop up to items.length.","net_complexity":"One changed condition.","why_current_shape_insufficient":"A list with one item always totals zero."}}
```
