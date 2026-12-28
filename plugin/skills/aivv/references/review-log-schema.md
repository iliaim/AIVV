# The Saved Review

`stage-native-solo-review.mjs` builds the record of a review and
`storage-paths.mjs publish-review` saves it. [native-solo.md](native-solo.md#6-save-the-answer)
has both commands. Nobody writes a record by hand. The meaning of each field is in
`.aivv/schemas/review-log.json`.

`publish-review` is the only way to save a new review. It checks the record, takes the
file name from its `id` and refuses an `id` that is already saved. If it fails, the review
is not saved: say so, show the findings, and start no viewer and no fix.

After saving, show `Review saved: <id>`. Add `/aivv-view <id> --summary` only when step 7
of `native-solo.md` allows it and the
[manual viewer command rules](viewer-hook.md#manual-viewer-command) also allow it.

## Add Something to the Record

Write a JSON object to a file and give it to `stage` between the answer and the file for
the record:

```bash
node "$AIVV_ROOT/tools/stage-native-solo-review.mjs" stage "$D/context.json" "$D/prepared.json" \
  "<prepared_sha256>" "$D/answer.md" "$D/completion.json" "$D/review.json"
```

| Field | Meaning |
|---|---|
| `warnings` | A list of texts for the reader of the record. |
| `decision_checkpoint` | A decision that the user made before saving. See [auto-chain-handoff.md](auto-chain-handoff.md#decision-checkpoint). |
| `message_sha256` | From `parse`: proves that the user saw this answer before deciding. |
| `predecessor_review_id`, `predecessor_detection_method` | See below. |

`stage` fills in everything else.

## Predecessor Linkage

A review that comes after a fix can name the review before it. `/aivv-fix` then looks
harder at a problem that came back.

- `--predecessor-review-id=<id>`: that one. `none`: no link.
- Otherwise the newest completed review of the same project from the last 24 hours, if
  `/aivv-fix` has worked on it since, and at least 70% of the files in the findings of
  both are the same. Its `predecessor_detection_method` is `"auto-heuristic"`.

To add the link from an old review to its fix, use the separate
[`backfill-review` route](../../aivv-fix/references/document-and-calibration.md#predecessor-backfill-on-fix-log--review-log).

## Runtime Evidence

A finding about what a page looks like or does can be tested in a browser. AIVV writes the
tests. The user runs them, because AIVV does not open a browser itself.

`--runtime` or `--emit-runtime-probes`: after saving the review, write the tests. This
creates files in the project, in `.aivv/runtime-probes/<review-id>/`:

```bash
node "$AIVV_ROOT/tools/runtime-evidence.mjs" emit --review "<state_dir>/review-<id>.json"
```

Show the command it prints in `run`, and what the user must fill in first.

`--ingest-runtime-results <file>`: no review. Add the results to the review that the tests
belong to; its ID is the name of their folder:

```bash
node "$AIVV_ROOT/tools/runtime-evidence.mjs" ingest --review "<state_dir>/review-<id>.json" --results "<file>"
```

`<state_dir>` is in `context.json`. A test that fails with its own `finding condition:`
text refutes the finding. A page that did not load counts as `error`, and a test that was
not filled in as `skipped`. Neither says anything about the finding.

## Canonical JSON Form

- 2 spaces, no tabs, one newline at the end.
- UTF-8. Do not escape ordinary characters such as `é`.
- Leave out optional fields without a value. Write `null` only where it means something.
- An empty list is `[]`.
- `/` in paths.
- Escape control characters.

## Canonical Example (Validator-Verified)

A review of one file with one finding, as `stage` writes it:

```json
{
  "schema_version": 2,
  "id": "2026-12-06T08-00-00-a1b2",
  "command": "aivv",
  "status": "completed",
  "invoked_at": "2026-12-06T08:00:00Z",
  "completed_at": "2026-12-06T08:01:00Z",
  "target_project": "/path/to/project",
  "lens": "general",
  "reviewers": 1,
  "review_mode": "cold_single_review",
  "capability_degradations": [],
  "trust_summary": {
    "review_mode": "cold_single_review",
    "reviewers": { "count": 1, "labels": ["reviewer"] },
    "lenses": { "applied": ["general"], "detected": [] },
    "agreement": "single",
    "filtering": { "hidden_count": 0, "forced_show_count": 0 },
    "evidence_posture": [],
    "capability_degradations": []
  },
  "decision_checkpoint": {
    "required": false,
    "interactive": false,
    "reason_codes": [],
    "recorded_at": "2026-12-06T08:01:00Z"
  },
  "assurance_plan": {
    "scope": "Does the login limit work?",
    "criticality": "medium",
    "required_evidence": [
      {
        "id": "E001",
        "kind": "verifier-result",
        "required": true,
        "applies_to_finding_refs": ["F001"]
      }
    ],
    "acceptance_criteria": [
      {
        "id": "C001",
        "statement": "Fail four times, log in, fail once more: the answer must be true.",
        "applies_to_finding_refs": ["F001"]
      }
    ]
  },
  "review_scope": {
    "subject_type": "file",
    "final_scope": "Does the login limit work?",
    "included_files": ["src/login.js"],
    "target_project": "/path/to/project",
    "state_target": "/path/to/project",
    "scope_confirmation": {
      "mode": "announce",
      "was_trivial": true,
      "classification_reason": "explicit-file",
      "proposed_scope": "Does the login limit work?",
      "options_offered": [],
      "proposal_revision": 1,
      "user_choice": "explicit-request-announced",
      "invocation_id": "2026-12-06T08-00-00-a1b2",
      "proposal_id": "2026-12-06T08-00-00-a1b2:scope:1",
      "confirmed_scope": "Does the login limit work?",
      "resolved_method": {
        "reviewer_count": 1,
        "lenses": ["general"],
        "review_mode": "cold_single_review",
        "thoroughness": "balanced",
        "direction_enabled": true,
        "severity_model": "default",
        "replication_count": 1,
        "reviewers": [
          {
            "label": "reviewer",
            "lens": "general",
            "dispatch_path": "native",
            "provider": null,
            "model": "inherited",
            "reasoning": null
          }
        ],
        "display": "1 reviewer; mode cold_single_review; lenses general; balanced depth; 1 reviewer per lens; direction on; severity model default; reviewer/general via native provider=unreported model=inherited/unreported reasoning=unreported"
      }
    }
  },
  "review_prompt_profile": {
    "prompt_name": "aivv-review",
    "full_prompt_available": false,
    "lens": "general",
    "reviewer_count": 1,
    "thoroughness": "balanced",
    "direction_enabled": true,
    "severity_model": "default"
  },
  "reviewer_roster": [
    {
      "label": "reviewer",
      "lens": "general",
      "dispatch_path": "native",
      "provider": null,
      "model": "inherited",
      "reasoning": null,
      "display_name": "reviewer",
      "status": "completed",
      "model_source": "host-inherited-unreported",
      "finding_refs": ["F001"]
    }
  ],
  "findings": [
    {
      "ref": "F001",
      "description": "The counter of failed logins is never reset",
      "agreement": "solo",
      "quality_profile": "modern",
      "file": "src/login.js",
      "line": 4,
      "fingerprint": "835fc6ac6f0f45abdaf13d9d0e901d188e32a43c",
      "severity": "MAJOR",
      "category": "code-bug",
      "confidence": "HIGH",
      "evidence": [
        { "kind": "internal-repo", "ref": "src/login.js:4", "excerpt": "if (ok) return true;" }
      ],
      "impact": "After five failed logins in total, nobody can log in again.",
      "severity_rationale": "Every user reaches this in normal use.",
      "recommended_next_step": "fix-now",
      "verification_path": "Fail four times, log in, fail once more: the answer must be true.",
      "proportional_remediation": {
        "present_problem": "A successful login keeps the old count.",
        "simplest_viable_correction": "Set failed to 0 when ok is true.",
        "net_complexity": "One line.",
        "why_current_shape_insufficient": "The count only ever grows."
      }
    }
  ]
}
```
