# What the Investigator Answers

A JSON array with one object per finding, and nothing before or after it. Leave a field
out when it does not apply.

```json
[
  {
    "finding_id": "F001",
    "verdict": "fix-required",
    "category": "code-bug",
    "summary": "Four older endpoints read the raw request and skip the project's form checks. Move them to forms.",
    "root_cause_analysis": {
      "surface_symptom": "POST /task saves a task without a name.",
      "problem_specification": "It happens on every request to tasks.py, approvals.py and server.py. It does not happen in projects.py, which reads its input through a form class. projects.py was written after the project introduced forms.",
      "hypotheses": [
        {
          "hypothesis": "The project never had input checks.",
          "prediction_if_true": "No endpoint uses a form class.",
          "discriminating_check": "projects.py:87 checks its input with ProjectForm.",
          "result": "refuted"
        },
        {
          "hypothesis": "Endpoints from before the forms were never moved.",
          "prediction_if_true": "Every endpoint without a form is older than the commit that added forms.",
          "discriminating_check": "git log: the four files are older than a1b2c3d (adds forms), projects.py is newer.",
          "result": "supported"
        }
      ],
      "why_1": "save_task() reads request.json directly.",
      "why_2": "tasks.py was written before the project had forms.",
      "why_3": "Forms were introduced for new endpoints only, so two ways to read input exist.",
      "root_cause": "The form checks were introduced without moving the older endpoints, which left a second way in without checks.",
      "root_cause_category": "design-flaw",
      "confidence": "high",
      "evidence": ["tasks.py:142: data = request.json[\"task\"]", "projects.py:87: form.validate_on_submit()"],
      "class_signature": "request\\.(json|form)\\["
    },
    "class_sibling_triage": [
      { "file": "approvals.py:203", "verdict": "confirmed", "reason": "Reads the raw request in the same way." },
      { "file": "server.py:512", "verdict": "false-positive", "reason": "Reads a key that the server itself has set." }
    ],
    "fix_proposal": {
      "description": "In tasks.py save_task() and approvals.py approve(), read the input through a form class like ProjectForm. Empty descriptions stay allowed.",
      "files_to_modify": ["tasks.py", "approvals.py"],
      "net_complexity": "Removes the second way to read input. Adds two small form classes in the existing style.",
      "risks": ["A client that sends a task without a name now gets a 400."]
    },
    "prevention_plan": {
      "mechanism": "none-new",
      "rationale": "fix-eliminates-class",
      "description": "No endpoint reads the raw request any more, and new ones already use forms."
    }
  }
]
```

## Every Finding

| Field | Content |
|---|---|
| `verdict` | `fix-required`. `already-correct`: there is nothing to fix. `summary` says whether the finding was wrong or somebody has fixed it since, with the evidence. `clarification-needed`: only the user can decide, with the question in `summary`. `wont-fix`: real, but a fix costs more than it brings; the user decides. |
| `category` | `code-bug`, `design-flaw`, `process-violation`, `documentation-gap`, `clarification-needed` or `improvement`. Keep the category of the finding unless it is clearly wrong. |
| `summary` | One or two sentences for the user: the cause and the fix. |
| `problem_specification` | Where and when it happens, where it does not although it could, and what makes the difference. |
| `hypotheses[]` | As in the example. `result` is `supported`, `refuted` or `untested`. A cause with `confidence: high` does not rest on an untested one. |
| `why_1` to `why_5` | As many as the chain has. |
| `root_cause_category` | `code-error`, `design-flaw`, `missing-guardrail`, `process-gap` or `knowledge-gap`. |
| `confidence` | `high`, `medium` or `low`. |
| `evidence[]` | Lines, command output or quotes that carry the cause, each with its place. |
| `fix_proposal` | `description`, `files_to_modify` (every file, relative to the project folder), `net_complexity`, `risks[]`. |
| `prevention_plan` | A decision, see below. |

With another verdict than `fix-required`, leave `fix_proposal` and `prevention_plan` out.

## When It Applies

**Low confidence:** `confidence_gap` says what is missing. `confidence_gap_shape` is
`code-shaped` if more reading can find it, `context-shaped` if only the user knows.

**`code-bug` and `design-flaw`** need one of these in `root_cause_analysis`:

- `class_signature`, a pattern for `grep -E` that matches the line of the finding, with a
  verdict in `class_sibling_triage[]` for every other match: `confirmed`, `false-positive`
  or `ambiguous`;
- `class_assessment`: `{"self_contained": true, "justification": "why no other place can
  have it", "searched_pattern_negative": "the pattern that found no other place"}`.

**One fact in several files:** `scope_search_seed`, a pattern for that name, value or rule.
Its matches go into `class_sibling_triage[]` too, with `"pattern": "scope_search_seed"`.

**`documentation-gap`:**

- `verification_method` and `verification_evidence` in `root_cause_analysis` say how you
  know that the new text is true, in at most 120 characters: `code-trace` (`file:line`),
  `grep-pattern-match` (pattern and count), `test-execution` (test name),
  `external-doc-lookup` (URL, with the exact quote in `evidence`), `runtime-observation`
  (only what the user supplied) or `unable-to-verify`. With `unable-to-verify`, set
  `confidence: low` and do not propose a text.
- `verbatim_doc_content` in `fix_proposal` is the exact text for the document, without notes
  to the reader of this answer. `doc_location` says where it goes: `after section: <heading>`,
  `before section: <heading>`, `end of document` or `replace: <the exact old text>`.

**The design is the cause:** `architectural_remediation_check` in `root_cause_analysis`:

```json
{
  "immediate_root_cause": "The timer is drawn before its size is known.",
  "class_root_cause": "Two components hold the same frame size, and people keep them equal by hand.",
  "sibling_surface_scan": ["Timer.tsx:40 and Pomodoro.tsx:12 both set the frame size."],
  "local_option": { "option_id": "local", "description": "Wait for the size in Pomodoro.tsx.", "files": ["Pomodoro.tsx"], "residual_risk": "The two sizes can still drift apart." },
  "architectural_option": { "option_id": "shared-frame", "description": "Move the frame into one component.", "files": ["Frame.tsx", "Timer.tsx", "Pomodoro.tsx"], "residual_risk": "None for the frame." },
  "recommended_option": "shared-frame",
  "recommendation_rationale": "The local change leaves the cause in place."
}
```

If you were told that a design cause is likely and you find none, say in `evidence` what you
searched and why the places do not hold the same decision.

**A cause outside the limits of the request:** `deeper_cause_out_of_scope`, one sentence.

**Several real solutions:** `alternative_approaches[]` in `fix_proposal`, each with
`approach_id`, `description`, `pros`, `cons` and `recommended`, one of them `true`.

**An improvement:** `effort` in `fix_proposal`: `trivial`, `moderate` or `invasive`.

**New prevention:** `mechanism` (`hook`, `validator`, `test`, `pattern-doc`, `schema` or
`rule`), `eligibility_basis` (`confirmed-recurrence`, `systemic-failure-class`,
`high-impact-safety-security` or `existing-control-failed`), `eligibility_evidence`,
`description`, `enforcement_level` (`blocking`, `warning` or `advisory`) and
`implementation_details`. With `none-new`, the `rationale` is `isolated-one-off`,
`existing-control-sufficient`, `fix-eliminates-class` or `prevention-cost-exceeds-risk`.

**`CRITICAL` findings**, and `MAJOR` ones where it is known: `incident_context` with
`detection_failure`, why no test or check caught it, and `contributing_factors[]`, each with
`factor` and `factor_type` (`code`, `process`, `knowledge`, `environment`, `tooling` or
`data`).

**Findings that share one cause:** give the full answer once. The others name it in
`related_findings` with `"shared_root_cause": true`, and their `fix_proposal.description`
says which finding's fix covers them.
