# Builds the record that every view reads from one line of `storage.mjs load`.
# `view-loader.sh` runs it.

# One spelling per finding id, so that records written in different styles join:
#   "F001", "F1-some-slug" → "F1"
#   "F-C1", "FC01" → "FC1"   (a letter tells findings apart: F-C1 and F-M1 are not the same)
#   "F001-cls2", "F001-sib1" → "F1-cls2", "F1-sib1"   (the same problem in another place)
#   anything else → as-is
def fnorm:
  if . == null then null
  else tostring | if test("^F-?[A-Z]?[0-9]+([-_].*)?$") then
    capture("^F-?(?<letter>[A-Z]?)(?<num>[0-9]+)(?:[-_].*?)??(?<place>(-(cls[0-9]+|cls-overflow|sib[0-9]+))*)$")
    | "F" + .letter + (.num | tonumber | tostring) + .place
  else . end end;

def finding_id:
  .ref // .id | if . == null then null else tostring end;

def array_or_empty:
  if . == null then []
  elif type == "array" then .
  else [.] end;

# Older logs list plain text where newer ones list objects. Text becomes the named field.
def entries_with_text($field):
  array_or_empty | map(if type == "object" then . else {($field): tostring} end);

# The views read fields of these blocks, so a block with another type counts as not recorded.
def object_or_null:
  if type == "object" then . else null end;

# The warning for a block that is left out because it has another type.
def shape_warning($name; $expected; $review_id; $input_file):
  if . == null then empty
  elif type == $expected then empty
  else { file: $input_file, kind: "field_shape_coerced",
         detail: ($name + " coerced from " + type
                  + (if $expected == "object" then " to null: " else " to empty array: " end)
                  + ($review_id // "unknown" | tostring)) }
  end;

# Rows of one fix session, by finding.
def by_finding:
  reduce (.[] | select(.finding_id | type == "string")) as $row ({}; .[$row.finding_id | fnorm] += [$row]);

def fix_session:
  {
    invocation_id,
    status,
    ended_at,
    changed_files,
    addressed: ([.findings_addressed[] | {(fnorm): .}] | add // {}),
    plans: (.fix_plans | by_finding),
    changes: (.changes_summary | by_finding),
    checks: (.verification_cycles | by_finding),
    evidence: (.objective_evidence | by_finding),
    # A finding can be on one of the two lists without an entry of its own. A later decision counts first.
    decisions: (def listed($disposition): {finding_id, $disposition, rationale: (.rationale // .reason)};
      [(.findings_deferred[] | listed("deferred")), (.findings_wont_fix[] | listed("wont_fix")), .final_dispositions[]] | by_finding)
  };

# A change that did not hold gives way to a later one in the same file.
def standing_changes:
  . as $rows
  | [ range(length) as $i | $rows[$i]
      | select((.fix_outcome | IN("regression-introduced", "abandoned") | not)
               or (.file as $file | $rows[$i + 1:] | any(.file == $file) | not)) ];

# The last session that worked on a finding. Later sessions that never mention it change nothing.
def last_session($sessions; $id):
  [$sessions[] | select(.addressed[$id] or .changes[$id] or .checks[$id] or .decisions[$id])] | last;

def last_check($sessions; $id):
  last_session($sessions; $id).checks[$id] | last;

def last_plan($sessions; $id):
  [$sessions[].plans[$id] // empty] | last | last;

# What the fix sessions, oldest first, say about one finding.
def resolution($sessions; $id):
  last_session($sessions; $id) as $worked
  | ([$sessions[].changes[$id] // empty] | last // [] | standing_changes) as $changes
  | {
      addressed: ($worked.addressed[$id] != null),
      fix_invocation_id: ($worked // ($sessions | last)).invocation_id,
      cycle_status: ($worked // ($sessions | last)).status,
      cycle_changed_files: ($worked // ($sessions | last)).changed_files,
      final_disposition: ($worked.decisions[$id] | last),
      decided_at: (($worked.decisions[$id] | last | .decided_at) // $worked.ended_at),
      evidence: ($worked.evidence[$id] // [] | map({ref, outcome, summary})),
      fix_outcome: ($worked.changes[$id] | last | .fix_outcome),
      change_summary: ($changes[0].change // null),
      changes: ($changes | map({file: (.file // null), change: (.change // null)})),
      root_cause: ([$changes[].root_cause // empty] | first // null),
      files_modified: ([$changes[].file // empty] | if length == 0 then null else unique end)
    };

def first_file:
  .file // .file_path // (.files | if type == "array" then .[0] else . end) // null;

def project_finding($root; $decision_match):
  finding_id as $raw |
  {
    id: $raw,
    f_id_display: (
      if $raw == null then null
      else
        ($raw | fnorm) as $canon |
        # An id like F001 or F-C1 is shown as it was written.
        if $raw | test("^F-?[A-Z]?[0-9]+$") then {primary: $raw, review_ref: null}
        else {primary: $canon, review_ref: (if $raw == $canon then null else $raw end)} end
      end
    ),
    severity: (.severity // "MINOR" | tostring | ascii_upcase),
    impact_tier: (.impact_tier // null),
    likelihood: (.likelihood // null),
    confidence: (.confidence // null),
    category: (.category // null),
    summary: (.description // .summary // .title // ""),
    title: (.title // null),
    file: first_file,
    scope_ref: (.scope_ref // null),
    location_label: (
      first_file // (.scope_ref | object_or_null | if . == null then null else "\(.kind):\(.ref)" end)
    ),
    line: (.line // null),
    line_anchors: (
      if (.line_anchor // null) == null then null
      else
        [.line_anchor | tostring | split(",") | .[] |
         gsub("^\\s+|\\s+$"; "") |
         ltrimstr("L") |
         if test("^[0-9]+$") then tonumber else empty end]
      end
    ),
    reviewer: (.reviewer // null),
    lens: (.lens // $root.lens // null),
    rule_id: (.rule_id // null),
    devils_advocate: (.devils_advocate // false),
    grounded_by: (.grounded_by | entries_with_text("source_ref")),
    quality_profile: (.quality_profile // null),
    evidence: (.evidence | entries_with_text("excerpt")),
    runtime_evidence: (.runtime_evidence | object_or_null),
    impact: (.impact // null),
    severity_rationale: (.severity_rationale // null),
    recommended_next_step: (.recommended_next_step // null),
    verification_path: (.verification_path // null),
    proportional_remediation: (.proportional_remediation | object_or_null),
    agreement: (.agreement // null),
    reported_by: (
      [$root.reviewer_roster | array_or_empty | .[] | object_or_null | values
       | select($raw != null and (.finding_refs | array_or_empty | any(. == $raw))) | .display_name // .label // empty]
    ),
    agreement_count: (.agreement_count // null),
    agreement_diversity: (.agreement_diversity // null),
    reviewer_attribution: (
      if (.reviewer_attribution // null) | type == "array" then .reviewer_attribution
      else null end
    ),
    reviewer_attribution_legacy_text: (
      if (.reviewer_attribution // null) | type == "array" then null
      elif (.reviewer_attribution // null) | type == "string" then .reviewer_attribution
      else (.convergence // .cross_reviewer_agreement // null) end
    ),
    fingerprint: (.fingerprint // null),
    improvement: (.improvement // null),
    value: (.value // null),
    effort: (.effort // null),
    suggested_action: (.suggested_action // .suggested_fix // null),
    fix_status: (.fix_status // null),
    decision: ($decision_match // null),
    devils_advocate_signals: (
      if (.devils_advocate_signals // null) == null then null
      else .devils_advocate_signals | entries_with_text("prose") end
    )
  };

def warnings_for_finding($input_file):
  [
    (if (has("ref") and (has("id") | not)) then
       { file: $input_file, kind: "field_alias_applied", detail: "id projected from `ref`" }
     else empty end),
    (if (has("description") and (has("summary") | not)) then
       { file: $input_file, kind: "field_alias_applied", detail: "summary projected from `description`" }
     else empty end),
    (if (has("files") and (has("file") | not)) then
       { file: $input_file, kind: "field_alias_applied", detail: "file projected from `files[0]`" }
     else empty end),
    (if (has("file_path") and (has("file") | not)) then
       { file: $input_file, kind: "file_path_aliased_to_file", detail: "file projected from `file_path`" }
     else empty end),
    (if (has("suggested_fix") and (has("suggested_action") | not)) then
       { file: $input_file, kind: "field_alias_applied", detail: "suggested_action projected from `suggested_fix`" }
     else empty end),
    (if (has("convergence")) then
       { file: $input_file, kind: "field_alias_applied", detail: "reviewer_attribution projected from `convergence`" }
     else empty end),
    (if (has("cross_reviewer_agreement")) then
       { file: $input_file, kind: "field_alias_applied", detail: "reviewer_attribution projected from `cross_reviewer_agreement`" }
     else empty end),
    (if (has("severity") | not) then
       { file: $input_file, kind: "field_default_applied", detail: "severity defaulted to MINOR" }
     else empty end),
    (if (has("fingerprint") | not) then
       { file: $input_file, kind: "fingerprint_missing", detail: "no fingerprint in source" }
     else empty end),
    (if ((.quality_profile // null) != "modern")
        and (
          ((.evidence // []) | length) == 0
          or ((.impact // null) == null)
          or ((.severity_rationale // null) == null)
          or ((.recommended_next_step // null) == null)
          or ((.verification_path // null) == null)
          or ((.proportional_remediation // null) == null)
        ) then
       { file: $input_file, kind: "finding_quality_legacy_weak",
         detail: ("legacy finding lacks modern handoff fields: " + (finding_id // "unknown")) }
     else empty end),
    (if ((.quality_profile // null) == "modern")
        and ((.proportional_remediation // null) == null) then
       { file: $input_file, kind: "finding_quality_modern_incomplete",
         detail: ("historical modern finding predates proportional-remediation handoff: " + (finding_id // "unknown")) }
     else empty end),
    (if ((.grounded_by // null) != null) and ((.grounded_by | type) != "array") then
       { file: $input_file, kind: "field_alias_applied",
         detail: ("grounded_by read from " + (.grounded_by | type) + ": " + (finding_id // "unknown")) }
     else empty end),
    (if ((.evidence // null) != null) and ((.evidence | type) != "array") then
       { file: $input_file, kind: "field_alias_applied",
         detail: ("evidence read from " + (.evidence | type) + ": " + (finding_id // "unknown")) }
     else empty end),
    (if finding_id != null and (finding_id | test("^F-?[A-Z]?[0-9]+([-_].*)?$") | not) then
       { file: $input_file, kind: "fnorm_unparseable_id_form", detail: ("unparseable F-id form: " + finding_id) }
     else empty end),
    (if (.line_anchor // null) != null and
        (.line_anchor | tostring | split(",") | any(test("[^L0-9, ]"))) then
       { file: $input_file, kind: "field_dropped_unsupported_shape",
         detail: ("line_anchor partially unparseable: " + (.line_anchor | tostring)) }
     else empty end)
  ];

# True when an incident, problem or issue belongs to this review. $here lists the ids of this
# review by link type. A finding id such as F001 exists in every review, so it counts only when
# the record names no review and no fix session.
def belongs($here):
  ([ .links[]? | {type, id} ]
   + [ .source_fix_ref | object_or_null | values | {type: "fix_log", id: .fix_id} ]
   + [ .incident_ids[]? | {type: "incident", id: .} ]) as $links
  | any($links[]; . as $link | $here[$link.type] // [] | any(. == $link.id))
    or ((any($links[]; .type | IN("review_log", "fix_log")) | not)
        and any($links[]; .type == "finding" and (.id | fnorm as $id | $here.finding_ids | any(. == $id))));

def project_lifecycle_incident:
  {
    id: .id,
    status: .status,
    severity: .severity,
    summary: .summary,
    detected_at: .detected_at,
    resolved_at: .resolved_at,
    trigger: .trigger,
    recurrence_key: .recurrence_key,
    occurrence_count: .occurrence_count,
    rca_status: .rca_status,
    closure_profile: .closure_profile,
    links: (.links // []),
    evidence_count: ((.evidence // []) | length),
    sensitive: (.sensitive // false)
  };

def project_lifecycle_problem:
  . as $problem |
  {
    id: $problem.id,
    status: $problem.status,
    summary: $problem.summary,
    rca_status: $problem.rca_status,
    recurrence_keys: ($problem.recurrence_keys // []),
    incident_ids: ($problem.incident_ids // []),
    closure_gate_statuses: (($problem.closure_gates // {}) | with_entries(.value = .value.status)),
    retire_when: ($problem.retire_when // []),
    links: ($problem.links // []),
    evidence_count: (($problem.evidence // []) | length)
  };

def project_lifecycle_issue:
  . as $issue |
  {
    id: $issue.id,
    external_id: $issue.external_id,
    status: $issue.status,
    title: $issue.title,
    sync_status: ($issue.sync.status // "local-only"),
    github: ($issue.sync.github // null),
    owner: ($issue.owner // null),
    due_at: ($issue.due_at // null),
    acceptance_criteria: ($issue.acceptance_criteria // []),
    closure_criteria: ($issue.closure_criteria // []),
    labels: ($issue.labels // []),
    closure_gate_statuses: (($issue.closure_gates // {}) | with_entries(.value = .value.status)),
    links: ($issue.links // []),
    evidence_count: (($issue.evidence // []) | length)
  };

def saved_decisions($review_id):
  if .record == null then []
  elif .record.schema_version == 1 and .record.review_id == $review_id
       and (.record.decisions | type == "array" and all(
         type == "object" and (.finding_id | type == "string") and (.decision | IN("fix", "defer", "wont_fix", "needs_info"))))
  then .record.decisions | map({
    finding_id,
    finding_fingerprint: (.finding_fingerprint // null),
    decision,
    notes: (.notes // null),
    decided_by: (.decided_by // null),
    decided_at: (.decided_at // null)
  })
  else null end;

# Dismissed findings by fingerprint. The first entry for a fingerprint wins.
def by_fingerprint:
  reduce (reverse | .[]) as $entry ({}; reduce ($entry | .fingerprint, .matching_fingerprints[]? | strings) as $fingerprint (.;
    .[$fingerprint] = ($entry | del(.matching_fingerprints))));

# A review that could not be read. It has no findings to show, which is not the same as none found.
def unreadable($detail):
  {
    schema_version: 2,
    source_file: .file,
    review_id: (.file | sub("^.*review-"; "") | sub("\\.json$"; "")),
    review_meta: {lens: null, reviewers: null, review_mode: null, invoked_at: null, completed_at: null, status: "unreadable"},
    findings: [],
    loader_warnings: [{file, kind: "loader_error", detail: $detail}]
  };

def joined($store; $dismissed):
  .file as $file |
  (.review | .findings |= [.[]? | if type == "object" then . else {summary: tostring} end]) as $root |
  ($root.id // $root.review_id // null) as $review_id |
  (.fixes | map(fix_session)) as $sessions |
  ([$sessions[] | .addressed, .plans, .changes, .checks, .decisions | keys[] | select(test("-(cls|sib)"))] | unique) as $sub_ids |
  (.decisions // {} | saved_decisions($review_id)) as $decisions |
  ($sessions == [] and $review_id != null and ($root.fix_invocation_id // null) != null) as $unlinked |
  ([$root.findings[] | finding_id // empty | fnorm] | unique) as $finding_ids |
  {
    review_log: [$review_id // empty],
    fix_log: [$sessions[].invocation_id // empty],
    finding: [$root.findings[].fingerprint // empty],
    finding_ids: $finding_ids
  } as $here |
  ([$store.incidents[] | select(belongs($here)) | project_lifecycle_incident]) as $incidents |
  ($here + {incident: [$incidents[].id]}) as $here |
  ([$store.problems[] | select(belongs($here)) | project_lifecycle_problem]) as $problems |
  ($here + {problem_cluster: [$problems[].id]}) as $here |
  ([$store.issues[] | select(belongs($here)) | project_lifecycle_issue]) as $issues |
  [$store.damaged[] | select(.review == null or .review == $review_id) | {file, kind, detail} + (if .review == null then {scope: "store"} else {} end)] as $damaged |
  {
    schema_version: 2,
    source_file: $file,
    review_id: $review_id,
    review_meta: {
      lens: ($root.lens // null),
      reviewers: ($root.reviewers // null),
      review_mode: ($root.review_mode // null),
      invoked_at: ($root.invoked_at // null),
      completed_at: ($root.completed_at // null),
      status: ($root.status // null)
    },
    trust_summary: ($root.trust_summary | object_or_null),
    capability_degradations: ([$root.capability_degradations, ($root.trust_summary | object_or_null | .capability_degradations) | arrays[]] | unique),
    review_warnings: ($root.warnings | array_or_empty),
    provider_trust: ($root.provider_trust | object_or_null),
    review_scope: ($root.review_scope | object_or_null | if . == null then . else .evidence_sources |= entries_with_text("summary") end),
    plan_review: ($root.plan_review | object_or_null),
    review_prompt_profile: (
      ($root.review_prompt_profile | object_or_null) as $rpp |
      if $rpp == null then null
      # redaction_summary is sub-indexed (.redacted_values/.blocked_paths/.warnings), so it
      # needs the same guard one level down — the shape found in a real log on disk.
      else $rpp + { redaction_summary: ($rpp.redaction_summary | object_or_null) }
      end
    ),
    reviewer_evidence_packet: ($root.reviewer_evidence_packet | object_or_null),
    # Roster entries are themselves sub-indexed, so drop non-object entries too rather than
    # letting array_or_empty wrap a scalar into a one-element list the renderer would crash on.
    reviewer_roster: (
      ($root.reviewer_roster // []) |
      if type == "array" then map(select(type == "object")) else [] end
    ),
    findings: [
      $root.findings[] |
      (finding_id | fnorm // "") as $id |
      (.fingerprint | strings // "") as $fingerprint |
      project_finding($root; ($decisions // [] | map(select((.finding_id | fnorm) == $id or (.finding_fingerprint == $fingerprint and $fingerprint != ""))) | first)) + {
        fix_plan: last_plan($sessions; $id),
        verification_cycle: last_check($sessions; $id),
        resolution: (
          if ($sessions | length) > 0 then resolution($sessions; $id)
          elif $unlinked then
            {status: "unlinked", addressed: false, fix_invocation_id: null, cycle_status: null, change_summary: null, root_cause: null, files_modified: null}
          else null end
        ),
        # The same problem in other places. Only fix logs list these.
        sub_findings: [
          $sub_ids[] | select(startswith($id + "-")) as $sub | {
            id: ([$sessions[] | .addressed[$sub], (.plans, .changes, .checks, .decisions)[$sub][0].finding_id | values] | first),
            fix_plan: last_plan($sessions; $sub),
            verification_cycle: last_check($sessions; $sub),
            resolution: resolution($sessions; $sub)
          }
        ],
        wont_fix: ($dismissed[$fingerprint] | if . == null then null else . + {recurring_in_current_review: true} end)
      }
      | .files_modified = .resolution.files_modified
    ],
    lifecycle: {
      incidents: $incidents,
      problems: $problems,
      issues: $issues,
      loader_warnings: [$damaged[] | select(.kind == "lifecycle_record_malformed")]
    },
    loader_warnings: (
      [ $root.findings[] | warnings_for_finding($file) | .[] ]
      + [ select($unlinked) | { file: $file, kind: "fix_log_unjoinable", detail: "no fix-log references this review_id" } ]
      + [ ([$sessions[].addressed | keys[] | sub("-.*"; "")] | unique) as $fixed_ids
          | select(($finding_ids | length) > 0 and ($fixed_ids | length) > 0 and ($finding_ids - $fixed_ids) == $finding_ids)
          | { file: $file, kind: "addressed_unjoinable_id_shape", detail: "the fix log lists findings that are not in this review" } ]
      + [ (("provider_trust", "review_scope", "plan_review", "review_prompt_profile", "reviewer_evidence_packet") as $block
            | $root[$block] | shape_warning($block; "object"; $review_id; $file)),
          ($root.review_prompt_profile | object_or_null | .redaction_summary
            | shape_warning("review_prompt_profile.redaction_summary"; "object"; $review_id; $file)),
          ($root.reviewer_roster | shape_warning("reviewer_roster"; "array"; $review_id; $file)),
          ($root.reviewer_roster | arrays | length - (map(objects) | length) | select(. > 0)
            | { file: $file, kind: "field_shape_coerced", detail: "reviewer_roster dropped \(.) non-object entries: \($review_id // "unknown")" }) ]
      + [ .decisions | select($decisions == null) | { file, kind: "decisions_record_malformed", detail: "does not have the shape of an AIVV record" } ]
      + [ $damaged[] | select(.kind != "lifecycle_record_malformed") ]
    )
  };

# Every review of one line that `storage.mjs load` printed. A review that was asked for by name
# stops the run when it cannot be read; in a list it stays as an unreadable entry.
def envelopes:
  . as $store
  | (.dismissed | by_fingerprint) as $dismissed
  | .reviews[] as $review
  | $review
  | if .error != null then unreadable(.error)
    else try joined($store; $dismissed) catch (
      "has fields this viewer cannot read" as $detail
      | $review
      | if $store.named then "aivv-view: the review '\(.file)' \($detail).\n" | halt_error(65) else unreadable($detail) end
    ) end;
