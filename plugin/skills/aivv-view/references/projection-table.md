# Fields of `--json` and `--list`

`/aivv-view <review-id> --json` prints one review as a JSON object, joined with its fix
sessions, the saved decisions, the dismissed findings, and the incidents, problems and
issues that belong to it. Every other view is made from the same object.

Reviews that older versions of AIVV saved get the same fields. A value that was not
recorded is `null` or an empty list. Except where this page says otherwise, values are
printed as they were recorded, so an old review can hold a value of another type.

## Top Level

| Field | Content |
|---|---|
| `schema_version` | `2` |
| `source_file` | path of the saved review |
| `review_id` | its ID |
| `review_meta` | `lens`, `reviewers`, `review_mode`, `invoked_at`, `completed_at`, `status` |
| `trust_summary`, `provider_trust`, `review_scope`, `plan_review`, `review_prompt_profile`, `reviewer_evidence_packet`, `reviewer_roster` | the [recorded blocks](../../aivv/references/review-log-schema.md). A block that has an unknown form is left out. Text in `review_scope.evidence_sources` becomes `summary` of an entry |
| `capability_degradations` | what this run could not do |
| `review_warnings` | the `warnings` that the review recorded about itself |
| `findings` | see below |
| `lifecycle` | `incidents`, `problems` and `issues` of this review, and `loader_warnings` about them |
| `loader_warnings` | what could not be read: [loader-warnings.md](loader-warnings.md) |

## `findings[]`

The first of these recorded fields that is present gives the value:

| Field | Recorded as | Otherwise |
|---|---|---|
| `id` | `ref`, `id` | `null` |
| `severity` | `severity`, in capitals | `MINOR` |
| `summary` | `description`, `summary`, `title` | empty text |
| `file` | `file`, `file_path`, the first of `files` | `null` |
| `lens` | `lens` of the finding, `lens` of the review | `null` |
| `suggested_action` | `suggested_action`, `suggested_fix` | `null` |
| `devils_advocate` | `devils_advocate` | `false` |
| `reviewer_attribution` | `reviewer_attribution`, if it is a list | `null` |
| `reviewer_attribution_legacy_text` | `reviewer_attribution` if it is text, `convergence`, `cross_reviewer_agreement` | `null` |

Under their recorded name: `impact_tier`, `likelihood`, `confidence`, `category`,
`title`, `scope_ref`, `line`, `reviewer`, `rule_id`, `quality_profile`,
`runtime_evidence`, `impact`, `severity_rationale`, `recommended_next_step`,
`verification_path`, `proportional_remediation`, `agreement`, `agreement_count`,
`agreement_diversity`, `fingerprint`, `improvement`, `value`, `effort`, `fix_status`.

Worked out by the viewer:

| Field | Content |
|---|---|
| `f_id_display` | `primary`: the ID to show. `review_ref`: the recorded ID, if it is written differently |
| `location_label` | the file, or `kind:ref` of `scope_ref` |
| `line_anchors` | the line numbers in `line_anchor`, such as `L12,L40` |
| `evidence`, `grounded_by`, `devils_advocate_signals` | lists of objects. Recorded text becomes `excerpt`, `source_ref` or `prose` of an entry |
| `reported_by` | names of the reviewers in `reviewer_roster` whose `finding_refs` name this finding |
| `decision` | the entry in `decisions-<review-id>.json` with the same ID or fingerprint |
| `wont_fix` | the entry in `wont-fix-registry.json` with the same fingerprint, and `recurring_in_current_review: true` |
| `fix_plan` | the last plan for this finding |
| `verification_cycle` | the last check in the last session that worked on this finding |
| `resolution` | what the fix sessions did, see below |
| `files_modified` | the same as `resolution.files_modified` |
| `sub_findings` | the same problem in other places, as `id`, `fix_plan`, `verification_cycle` and `resolution`. The fix logs record them under IDs such as `F001-cls1` or `F001-sib1` |

To match a finding, `F001`, `F1` and `F1-some-name` count as the same ID.

### `resolution`

It is `null` if no fix session names the review, and `{"status": "unlinked", …}` if the
review names a fix session whose fix log was not found. Otherwise it describes the last
session that worked on the finding, or the last one of all if none did. Sessions are read
oldest first, archived ones before active ones.

| Field | Content |
|---|---|
| `addressed` | `true` if that session lists the finding in `findings_addressed` |
| `fix_invocation_id`, `cycle_status` | ID and status of that session |
| `cycle_changed_files` | every file that the session changed, for any finding, or `null` if its log does not say |
| `final_disposition` | the recorded decision about the finding. A finding that is only in `findings_deferred` has the `disposition` `deferred`, one that is only in `findings_wont_fix` has `wont_fix`, both with the recorded reason as `rationale` |
| `decided_at` | when that decision was made: its own time, otherwise the end of the session |
| `evidence` | what that session recorded as proof for the finding, as `ref`, `outcome` and `summary` |
| `fix_outcome` | the outcome of the last change in that session |
| `changes` | the changes that stand, as `file` and `change`, from the last session that changed something for this finding. A change with the outcome `regression-introduced` or `abandoned` is left out if a later one changed the same file |
| `change_summary`, `root_cause`, `files_modified` | the first text, the first cause and all files of these changes |

## `lifecycle`

| List | Fields |
|---|---|
| `incidents[]` | `id`, `status`, `severity`, `summary`, `detected_at`, `resolved_at`, `trigger`, `recurrence_key`, `occurrence_count`, `rca_status`, `closure_profile`, `links`, `evidence_count`, `sensitive` |
| `problems[]` | `id`, `status`, `summary`, `rca_status`, `recurrence_keys`, `incident_ids`, `closure_gate_statuses`, `retire_when`, `links`, `evidence_count` |
| `issues[]` | `id`, `external_id`, `status`, `title`, `sync_status`, `github`, `owner`, `due_at`, `acceptance_criteria`, `closure_criteria`, `labels`, `closure_gate_statuses`, `links`, `evidence_count` |

A record belongs to the review if it links the review, one of its fix sessions, the
fingerprint of one of its findings, or an incident or problem that belongs to the
review. An ID such as `F001` exists in every review. It counts only if the record names
no review and no fix session.

## `--list`

One object per review, newest first: `review_id`, `finding_count`, `lens`, `reviewers`,
`review_mode`, `status`, `invoked_at` and `source_file`, the path of the saved review. A
review that cannot be read has the status `list-error`, the `finding_count` `null`, and
`"warning": "list_parse_error"`.
