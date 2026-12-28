# Warnings About a Record

`loader_warnings` in the `--json` output says what the viewer could not read, or read
from an older form. `lifecycle.loader_warnings` does the same for incidents, problems
and issues. One entry:

```json
{"file": "<path of the record>", "kind": "fix_log_malformed", "detail": "is not valid JSON"}
```

`"scope": "store"` is added when the damaged record can belong to any review.

## Shown to People

Every view shows these as a sentence that says what is missing and what to do.

| Kind | What happened |
|---|---|
| `loader_error` | A review could not be read. It stays on the page of all reviews as "not readable". Opening it by its ID fails with exit code 65. |
| `fix_log_malformed` | A fix log could not be read, so what it fixed is not shown. |
| `wont_fix_registry_malformed` | The list of dismissed findings could not be read, so they are not marked. |
| `decisions_record_malformed` | The saved decisions could not be read, so they are not shown. |
| `lifecycle_record_malformed` | An incident, problem or issue could not be read, so it is not shown. |
| `fix_log_unjoinable` | The review names a fix session, but no fix log names the review. |
| `addressed_unjoinable_id_shape` | The fix logs list only findings that are not in the review. |
| `finding_quality_legacy_weak` | The finding lacks `evidence`, `impact`, `severity_rationale`, `recommended_next_step`, `verification_path` or `proportional_remediation`. |
| `field_shape_coerced` | A block of the review has an unknown form. It is left out, and `detail` names it. |

## Only in the Data

| Kind | What happened |
|---|---|
| `field_alias_applied`, `file_path_aliased_to_file` | The value comes from an older field or form, named in `detail`. |
| `field_default_applied` | The finding has no severity and counts as `MINOR`. |
| `fingerprint_missing` | The finding has no fingerprint, so it cannot be matched with a dismissed finding. |
| `finding_quality_modern_incomplete` | The finding is marked `modern` but has no `proportional_remediation`. |
| `fnorm_unparseable_id_form` | The ID of the finding has an unknown form. It is compared as it is written. |
| `field_dropped_unsupported_shape` | A part of `line_anchor` is not a line number and is left out. |

`warnings_to_show` in `scripts/humanize.jq` holds the sentences. A new kind that people
should see needs one there.
