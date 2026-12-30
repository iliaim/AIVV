# Adds what people read to an envelope from `view-loader.sh`: the `*_label` fields, `notices`, and
# each finding's `evidence_state`. Every view takes its words from here. See references/humanize.md.
#   jq -L <this directory> 'include "humanize"; humanize' < envelope.json

# The words for a recorded value. A value without an entry is shown as it was recorded.
def words($table):
  if type == "string" then $table[.] // . else . end;

def count($n; $one; $many):
  "\($n) \(if $n == 1 then $one else $many end)";

def recorded:
  select(. != null and . != "");

# A list, also when only one value was recorded.
def each:
  if type == "array" then .[] else . end;

# The recorded ones of these values, in one text.
def joined(values; $separator):
  [values | recorded | tostring] | join($separator);

# The same, as sentences: each text but the last gets a period if it ends without one.
def sentences(values):
  [values | recorded | tostring] | (.[:-1] | map(if test("[.!?]$") then . else . + "." end)) + .[-1:] | join(" ");

def lens_label:
  if type == "array" then [.[] | strings | lens_label] | unique | join(", ")
  else words({
    "general": "General review", "code": "Code review", "sec": "Security", "visual": "Visual design",
    "ux": "User experience", "polish": "Refinement suggestions", "compliance": "Compliance",
    "i18n": "Localization", "user-journey": "User journey", "perf": "Performance", "a11y": "Accessibility"
  }) end;

# The lens inside a sentence: "security", "code".
def lens_name:
  lens_label | if . == null then "" else tostring | ascii_downcase | sub(" review$"; "") end;

def mode_label($n):
  (if $n == null then "Several reviewers" else count($n; "reviewer"; "reviewers") end) as $reviewers
  | words({
      "cold_multi_review": "\($reviewers), run independently",
      "cold_multi_model": "\($reviewers) on different models, run independently",
      "cold_single_review": "Single reviewer",
      "same_agent_review": "Self-review: the agent checked its own work",
      "evidence_only_review": "Review of supplied files only, without the session"
    });

def severity_desc:
  words({
    "CRITICAL": "(must address before shipping)",
    "MAJOR": "(real defects, address soon)",
    "MINOR": "(small issues, low urgency)",
    "POLISH": "(a way to make this better — not a defect)"
  });

# Severity order and style. An older record can have another word; it is shown as recorded.
def severity_rank:
  {"CRITICAL": 0, "MAJOR": 1, "POLISH": 3}[.severity] // 2;
def severity_class:
  ["critical", "major", "minor", "polish"][severity_rank];

# Seconds since 1970. The built-in fromdateiso8601 of jq 1.6 is an hour off in summer.
def epoch:
  if type == "string" and test("^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(\\.\\d+)?Z$") then
    .[0:19] | [scan("\\d+") | tonumber] as [$y, $m, $d, $hour, $minute, $second]
    | (if $m > 2 then [$y, $m - 3] else [$y - 1, $m + 9] end) as [$y, $m]
    | (365 * $y + ($y / 4 | floor) - ($y / 100 | floor) + ($y / 400 | floor)
       + ((153 * $m + 2) / 5 | floor) + $d - 719469) * 86400
      + $hour * 3600 + $minute * 60 + $second
  else null end;

# "Sun Jan 4, 2026 at 9:05 AM", in the time zone of the reader's computer.
def date_label:
  . as $recorded | epoch
  | if . == null then $recorded else
      localtime as [$year, $month, $day, $hour, $minute, $second, $weekday]
      | ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][$weekday] + " "
        + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][$month]
        + " \($day), \($year) at \(($hour + 11) % 12 + 1):\("0\($minute)"[-2:]) \(if $hour < 12 then "AM" else "PM" end)"
    end;

def duration_label($from; $to):
  ($from | epoch) as $from | ($to | epoch) as $to
  | if $from == null or $to == null or $to < $from then null
    else ($to - $from) | "\(. / 60 | floor)m \(. % 60)s" end;

def title_label:
  if . == null then null
  else tostring | gsub("_"; " ") | ascii_downcase | split(" ")
    | map((.[0:1] | ascii_upcase) + .[1:]) | join(" ") end;

def sentence_label:
  if . == null then null
  else tostring | gsub("[-_]"; " ") | (.[0:1] | ascii_upcase) + .[1:] end;

# How many reviewers stand behind a finding. Not said when there was only one reviewer.
def agreement_label($reviewers):
  (.severity == "POLISH") as $is_polish
  | (if $is_polish then "suggested" else "spotted" end) as $verb
  | (.lens | if type == "array" then map(lens_name) | join(" and ") else lens_name end) as $lens
  | (.agreement // .reviewer_attribution_legacy_text) as $agreement
  | (.reported_by | length) as $reported
  | if $agreement == null then null
    elif $reviewers == 1 and ($agreement | IN("solo", "single")) then null
    # The reviewers' own lists of findings are more exact than the recorded word, which can also be wrong.
    elif ($reviewers | type) == "number"
      and (($reported > 0 and $reported < $reviewers and ($agreement | IN("unanimous", "majority")))
        or ($reported > 1 and ($agreement | IN("dissent", "lens-domain-catch"))))
    then "\($reported) of \($reviewers) reviewers reported this"
    elif $agreement == "lens-domain-catch" then "Only one \($lens) reviewer reported this"
    elif $agreement == "cross-lens-convergence" then "Reviewers for \($lens) each reported this"
    elif $agreement == "intra-lens-convergence" then "All \($lens) reviewers reported this"
    elif $agreement | IN("alpha_unique", "solo-alpha", "unique-to-alpha", "unique-alpha", "solo_alpha") then "Reviewer A \($verb) this"
    elif $agreement | IN("beta_unique", "solo-beta", "unique-to-beta", "unique-beta", "solo_beta") then "Reviewer B \($verb) this"
    else $agreement | words({
      "unanimous": "All reviewers reported this",
      "majority": "Most reviewers reported this",
      "dissent": "Reviewers disagreed about this",
      "solo": "One reviewer reported this",
      "cross_reviewer_convergent": "Both reviewers \($verb) this",
      "devils_advocate_convergent": "Confirmed by adversarial check"
    }) end;

def multi_model_agreement_label:
  if (.agreement_count | type) != "number" or .agreement_count < 2 then null
  elif .agreement_diversity == "cross-provider" then "\(.agreement_count) reviewers from different providers agreed"
  else "\(.agreement_count) reviewers agreed" end;

def provider_trust_label:
  if . == null then null
  else
    def short_hash: . // "unknown" | tostring | .[0:12];
    ([.warnings[]? | if type == "object" then .code // .kind // "warning" else . end | tostring] | unique | join(", ")) as $warnings
    | "\(.provider // "provider") · \(.auth_mode // "auth") · \(.destination_shape // "destination")"
      + " · prompt \(.prompt_sha256 | short_hash) · policy \(.policy_sha256 | short_hash)"
      + " · blocked \([.blocked_paths[]?] | length) · redacted \([.redactions[]?] | length)"
      + (if $warnings == "" then "" else " · warnings: \($warnings)" end)
  end;

# The decision of the last fix run about a finding. Before version 0.7.0 a run could close one although the last check of
# the fix had failed: then the check counts. If the run left the finding open, and the user has said since then that the
# problem stays as it is, that counts.
def standing_decision:
  (.resolution.final_disposition.disposition // "" | tostring) as $recorded
  | (if ($recorded | startswith("closed")) and .resolution.final_disposition.supersedes == null
        and (.verification_cycle.status | IN("verified_unresolved", "needs_rework"))
     then "needs_rework" else $recorded end) as $decision
  | if ($decision | IN("deferred", "needs_evidence", "needs_rework")) and .wont_fix != null
      and (.wont_fix.decided_at | epoch) >= (.resolution.decided_at | epoch)
    then "wont_fix" else $decision end;

# What the records say about a finding, or about one of its `sub_findings`. The recorded decision
# counts first, then the outcome of the fix, then the check of the fix.
def evidence_state:
  .resolution as $fix
  | (.fix_status // "" | tostring | ascii_downcase) as $claimed
  | if $fix == null then
      if .wont_fix != null then "wont_fix"
      elif $claimed | startswith("fixed") then "legacy_fixed_claim"
      elif $claimed | startswith("deferred") then "deferred"
      else "no_fix_session" end
    elif $fix.status == "unlinked" then
      if .wont_fix != null then "wont_fix" else "fix_unjoinable" end
    else
      {
        "closed": "verified_resolved", "closed_with_residual_risk": "verified_resolved",
        "accepted_risk": "wont_fix", "false_positive": "wont_fix", "wont_fix": "wont_fix",
        "deferred": "deferred", "needs_evidence": (if $fix.addressed then "addressed_unverified" else "open" end),
        "needs_rework": "open", "reopened": "open"
      } as $by_decision
      | {
        "resolved": "verified_resolved", "verifier-pass-with-residual-warning": "verified_resolved",
        "regression-introduced": "open", "escalated": "open", "abandoned": "open"
      } as $by_outcome
      | {
        "verified_resolved": "verified_resolved", "verified_unresolved": "open", "needs_rework": "open"
      } as $by_check
      | $by_decision[standing_decision]
        // $by_outcome[$fix.fix_outcome // "" | tostring]
        // $by_check[.verification_cycle.status // "" | tostring]
        // (if $fix.addressed then "addressed_unverified"
            elif .wont_fix != null then "wont_fix"
            elif $fix.cycle_status == "deferred" then "deferred"
            else "open" end)
    end;

def state_label:
  words({
    "open": "Open",
    "no_fix_session": "No fix session yet",
    "fix_unjoinable": "Fix log not found",
    "addressed_unverified": "Addressed, not verified",
    "verified_resolved": "Verified resolved",
    "deferred": "Deferred",
    "wont_fix": "Won't fix",
    "legacy_fixed_claim": "Marked fixed, no fix log"
  });

# Proven to be fixed, or left as it is on purpose. Everything else still needs someone.
def settled:
  .evidence_state | IN("verified_resolved", "wont_fix");

# The state, or a more exact word when the fix log has one.
def status_label:
  evidence_state as $state
  | (standing_decision | select(. != "")) // (.resolution.fix_outcome // "" | tostring) | . as $result
  | if $state == "verified_resolved" and ($result | IN("closed_with_residual_risk", "verifier-pass-with-residual-warning"))
    then "Resolved, some risk remains"
    else {
      "false_positive": "Not a real problem",
      "accepted_risk": "Risk accepted",
      "needs_evidence": "\(if $state == "open" then "Open" else "Addressed" end), proof missing",
      "needs_rework": "Open, the fix needs rework",
      "reopened": "Reopened",
      "regression-introduced": "Open, the fix broke something",
      "escalated": "Open, needs a decision",
      "abandoned": "Open, the fix was given up"
    }[$result] // ($state | state_label) end;

def place_label:
  if .file == null then .location_label
  else "\(.location_label // .file)\(
    if (.line_anchors | type) == "array" and (.line_anchors | length) > 0 then ":L" + (.line_anchors | map(tostring) | join(",L"))
    elif .line != null then ":\(.line)" else "" end)" end;

# A test that was skipped or could not run says nothing about the finding.
def runtime_evidence_label:
  {"confirmed": "Confirmed in the running app", "refuted": "Refuted in the running app"}[.outcome? // "" | tostring];

# What a closed card says after the status.
def cautions:
  [.runtime_evidence_label, .confidence_label | values];

def decision_label:
  if . == null then null
  else .decision | words({"fix": "Fix", "defer": "Defer", "wont_fix": "Won't fix", "needs_info": "Needs info"}) end;

def evidence_kind_label:
  words({
    "internal-repo": "File", "websearch": "Web search", "webfetch": "Web page", "context7": "Library documentation", "runtime": "Runtime",
    "command": "Command", "state-log": "AIVV record", "thread": "Conversation",
    "unverified": "Not verified", "unverifiable": "Cannot be verified"
  });

def next_step_label:
  words({
    "fix-now": "Fix now", "investigate-first": "Investigate first", "document": "Document it",
    "defer-with-rationale": "Defer, and record why", "accept-risk": "Accept the risk"
  });

# Why the findings of this run cannot be taken as complete, or null.
def unfinished_sentence:
  {
    "in-progress": "This review has not finished. Findings can be missing.",
    "failed": "This review failed before it finished. Findings can be missing.",
    "abandoned": "This review was stopped before it finished. Findings can be missing.",
    "voided-workspace-drift": "Project files changed while this review ran, so its result does not count. Run the review again.",
    "unreadable": "This review could not be read, so its findings are not shown."
  }[.review_meta.status // "" | tostring];

# How many findings a humanized envelope has. A run that did not finish never says "no findings".
def count_label:
  (.findings | length) as $total
  | if $total > 0 then count($total; "finding"; "findings")
    elif .review_meta.status == "unreadable" then "not readable"
    elif .review_meta.unfinished_sentence != null then "not finished"
    else "no findings" end;

# A path without the reader's home directory, because reports are shared.
def short_path:
  (env.HOME // "") as $home
  | if $home != "" and startswith($home + "/") then "~" + .[($home | length):] else . end;

# Loader warnings that change what the reader can rely on, one entry per sentence. The other
# warnings only say which older field a value came from.
def warnings_to_show:
  [(.loader_warnings // [])[], (.lifecycle.loader_warnings // [])[]]
  | group_by(.kind)
  | map(
      . as $group | .[0].kind as $kind
      | {
          "loader_error": ". Restore the file, or run the review again.",
          "fix_log_malformed": ". What it fixed is not shown here. Restore the file or remove it.",
          "wont_fix_registry_malformed": ". Findings that you dismissed before are not marked as such.",
          "decisions_record_malformed": ". Your saved decisions are not shown.",
          "lifecycle_record_malformed": ". This incident, problem or issue is not shown."
        }[$kind] as $consequence
      | if $consequence != null then
          $group[] | . + {count: 1, sentence: "\(.file | short_path) \(.detail)\($consequence)"}
        else
          ($group | length) as $n
          | {
              "fix_log_unjoinable": "This review names a fix session, but its fix log was not found. Findings may already be fixed; check the code.",
              "addressed_unjoinable_id_shape": "The fix log lists findings that are not in this review, so the fix status shown here can be wrong.",
              "finding_quality_legacy_weak": "\(count($n; "finding was"; "findings were")) saved without evidence, impact or a way to check. Check it yourself before you act.",
              "field_shape_coerced": "Not shown, because it was recorded in an unknown form: \([$group[].detail | sub(" (coerced|dropped) .*"; "")] | unique | join(", "))."
            }[$kind] as $sentence
          | select($sentence != null) | $group[0] + {count: $n, sentence: $sentence}
        end
    );

# The limits and warnings of a run. AIVV's own tools record them as a code, often with details behind it.
def run_notes:
  {
    "WORKSPACE_DRIFT_UNVERIFIED": "Changes made during the review would not have been noticed",
    "WORKSPACE_DRIFT_SCOPED": "Only changes to the reviewed files would have been noticed during the review",
    "workspace_drift_detected_in_scope": "Reviewed files changed during the review, so findings on them can be out of date",
    "workspace_drift_detected_out_of_scope": "Other files of the project changed during the review",
    "workspace_drift_detected_warn_mode": "Files of the project changed during the review, so findings on them can be out of date",
    "SAME_AGENT_REVIEW": "There was no separate reviewer"
  } as $sentences
  # The list of reviewers says this already.
  | [.reviewer_roster[]? | select(.status == "failed") | "\(.label) gave no usable answer"] as $said
  | [.capability_degradations[]?, (.review_warnings[]? | if type == "object" then .message // .code else . end)]
  | map(recorded | tostring | sub("^REVIEWER_MISSING: "; "") | sub("\\.$"; "") | select(IN($said[]) | not)
      | ((. / ":")[0] // "") as $code
      | if $sentences[$code] == null then "Noted during the run: \(.)." else "\($sentences[$code])\(.[($code | length):])." end)
  | unique[];

def notices:
  def reason: if . == null or . == "" then "." else ": \(tostring | sub("\\.$"; ""))." end;
  [
    (select(.source_file // "" | test("[/\\\\](\\.aivv[/\\\\]state|\\.claude[/\\\\]sessions)[/\\\\]"))
      | "This review is saved in the project itself, so anyone who worked on the project can have written it. /aivv-fix asks to import it first."),
    (.trust_summary.high_risk_not_applied | arrays | map(tostring) | select(length > 0)
      | "No reviewer checked \(map(lens_label) | join(", ")), although this change looks high-risk there. To cover it, run /aivv --lens=\(join(","))."),
    (.reviewer_roster[]? | (.display_name // .label // "A reviewer") as $name | .status_reason as $reason
      | {
          "failed": "\($name) failed\($reason | reason) What it would have found is missing.",
          "skipped": "\($name) was skipped\($reason | reason) What it would have found is missing.",
          "unfilled": "\($name) was not started\($reason | reason) What it would have found is missing.",
          "degraded": "\($name) ran with limits\($reason | reason)"
        }[.status // "" | tostring] // empty),
    run_notes,
    # A run that was given up and left nothing in the project needs no attention.
    ([.findings[].resolution | objects | (.cycle_changed_files != []) as $changed
      | select($changed or .cycle_status != "abandoned")
      | ({"in-progress": "has not finished", "failed": "failed", "abandoned": "was stopped"}[.cycle_status // "" | tostring] // empty) as $result
      | "The fix run \(.fix_invocation_id) \($result).\(if $changed then " What it changed in your files may be unchecked." else "" end)"] | unique[]),
    (.loader_warnings_anomalous[] | .sentence)
  ];

def in_words_title:
  "In the reviewer\(if length == 1 then "'s" else "s'" end) words";

# Reviewers often name a source again whose quote already stands in the evidence. What they saw in a
# running program has no address, so there the quote decides.
def repeats($evidence):
  (.excerpt // "" | tostring) as $quote | .source_ref as $ref | (.source_type == "runtime" and $quote != "") as $seen
  | any($evidence[]; ($seen or .ref == $ref) and (.excerpt // "" | tostring | contains($quote)));

# What a card says about a humanized finding, in the order in which a reader needs it. The terminal
# and the HTML report both print this list: [{title, items: [{label, ref, text, excerpt}]}].
def card_parts:
  def part($title; items):
    {title: $title, items: [items | select(any(.ref, .text, .excerpt; . != null and . != ""))]} | select(.items != []);
  .resolution as $fix
  | standing_decision as $decision
  | ($fix.final_disposition | if $decision == "closed" or (.disposition // "" | tostring) != $decision then {} else . // {} end) as $outcome
  | (.proportional_remediation // {}) as $remedy
  # The investigator puts its reason or its question where the plan would be.
  | ({"already-correct": "Why nothing was changed", "wont-fix": "Why nothing was changed", "clarification-needed": "Open question"}[.fix_plan.verdict // ""] // "Planned fix") as $plan_title
  # A run begins with the finding's own text as the summary of its plan, which is no plan yet.
  | def plan_text: .summary as $problem | select((.resolution.changes // []) == []) | .fix_plan | values
      | .summary // .selected_approach | select(. != $problem);
  [
      part("Why it matters"; {text: .impact}),
      part("Why this severity"; {text: .severity_rationale}, {label: "Impact", text: .impact_tier_label}, {label: "Likelihood", text: .likelihood_label}),
      part("Evidence";
        (.evidence[] | {label: .kind_label, ref, excerpt}),
        (.evidence as $evidence | .grounded_by[] | select(repeats($evidence) | not)
          | {label: (.source_type | evidence_kind_label), ref: .source_ref, excerpt}),
        (.runtime_evidence | values | {label: "Test in the running app", ref: .spec_path, text: joined(.outcome, .assertion_message; ": ")})),
      part("Suggested fix";
        {text: (.suggested_action // $remedy.simplest_viable_correction)},
        (select(.suggested_action != null) | {label: "Smallest fix", text: $remedy.simplest_viable_correction}),
        {label: "What it adds", text: $remedy.net_complexity},
        {label: "Why it cannot stay as it is", text: $remedy.why_current_shape_insufficient},
        {label: "Improvement", text: .improvement},
        {label: "How to check", text: .verification_path},
        (select(settled | not) | {label: "Next step", text: .next_step_label})),
      part($plan_title; select($plan_title != "Planned fix" or $fix.final_disposition.disposition != "false_positive") | {text: plan_text}),
      part("What was changed"; ($fix.changes[]? | {ref: .file, text: .change}), {label: "Cause", text: $fix.root_cause}),
      part("Check of the fix"; {text: .verification_cycle.evidence}, ($fix.evidence[]?
        # A finding is closed only by checks that passed, so a failed one is from an attempt before that.
        | {label: (if .outcome == "fail" and $decision == "closed" then "Earlier attempt, failed" else .outcome | sentence_label end), ref, text: .summary})),
      part("Outcome"; {label: "Remaining risk", text: $fix.final_disposition.residual_risk}, {label: "Reason", text: $outcome.rationale}, {label: "Reopen when", text: $outcome.reopen_trigger}),
      part("Same problem elsewhere"; .sub_findings[] | {ref: .id, text: sentences(.status_label, (.resolution.changes[] | joined(.file, .change; ": ")), plan_text)}),
      part("Dismissed before"; .wont_fix | values | {text: joined((.decided_at | date_label), .reason; ": ")}),
      part("Devil's advocate"; .devils_advocate_signals[]? | {label: .kind, text: .prose}),
      part("Reported by"; {text: .reported_by_label}, {text: .agreement_label}, {text: .multi_model_agreement_label}),
      part("Your decision"; .decision | values | {text: joined(decision_label, .notes; ": ")}),
      part("Details"; {text: joined((.confidence | recorded | "\(tostring | ascii_downcase) confidence"), .category, (.rule_id | recorded | "rule \(.)"), (.effort | recorded | "effort \(tostring | ascii_downcase)"), (.value | recorded | "value \(tostring | ascii_downcase)"); " · ")})
    ];

def humanize:
  (.review_meta.reviewers) as $reviewers
  | .review_meta += {
      lens_label: (.review_meta.lens | lens_label),
      review_mode_label: (.review_meta.review_mode | mode_label($reviewers)),
      in_words: [.reviewer_roster[]? | select(.answer | recorded) | {by: (if $reviewers == 1 then null else .display_name // .label end), text: .answer}],
      based_on: [.trust_summary.evidence_posture | each | recorded],
      left_out_label: joined([.review_scope | objects | .excluded_or_dropped_scope, .dropped_scope, (.scope_confirmation | objects | .dropped_scope) | each] | unique[]; "; "),
      ran_at_label: (.review_meta.invoked_at | date_label),
      duration_label: duration_label(.review_meta.invoked_at; .review_meta.completed_at),
      unfinished_sentence: unfinished_sentence
    }
  | .provider_trust |= (if . == null then null else . + {provider_trust_label: provider_trust_label} end)
  | .reviewer_roster = [.reviewer_roster[]? | . + {lens_label: (.lens | lens_label)}]
  | .findings = [
      .findings[]? | . + {
        severity_class: severity_class,
        severity_desc: (.severity | severity_desc),
        impact_tier_label: (.impact_tier | title_label),
        likelihood_label: (.likelihood | title_label),
        value_label: (.value | if tostring | ascii_downcase | IN("high", "medium", "low") then title_label else null end),
        effort_label: (.effort | title_label),
        reported_by_label: (if $reviewers == 1 then null else [.reported_by[], .reviewer_attribution[]?] | unique | joined(.[]; ", ") end),
        agreement_label: agreement_label($reviewers),
        multi_model_agreement_label: multi_model_agreement_label,
        evidence_state: evidence_state,
        status_label: status_label,
        sub_findings: [.sub_findings[]? | . + {evidence_state: evidence_state, status_label: status_label}],
        wont_fix_label: (if .wont_fix != null then "Dismissed before" else null end),
        next_step_label: (.recommended_next_step | next_step_label),
        evidence: [.evidence[]? | . + {kind_label: (.kind | evidence_kind_label)}],
        runtime_evidence_label: (.runtime_evidence | runtime_evidence_label),
        confidence_label: (if .confidence == "LOW" then "Low confidence" else null end),
        decision_label: (.decision | decision_label),
        place_label: place_label,
        fix_plan_status_label: (.fix_plan.status | sentence_label),
        verification_cycle_status_label: (.verification_cycle.status | sentence_label)
      }
    ]
  | if .lifecycle == null then .
    else .lifecycle += {
      incidents: [.lifecycle.incidents[]? | . + {
        status_label: (.status | sentence_label),
        severity_label: (.severity | sentence_label),
        rca_status_label: (.rca_status | if . == null then null else "RCA " + (sentence_label | ascii_downcase) end),
        closure_profile_label: (.closure_profile | sentence_label)
      }],
      problems: [.lifecycle.problems[]? | . + {
        status_label: (.status | sentence_label),
        rca_status_label: (.rca_status | if . == null then null else "RCA " + (sentence_label | ascii_downcase) end)
      }],
      issues: [.lifecycle.issues[]? | . + {
        status_label: (.status | sentence_label | if . == null then null else sub("^Rca "; "RCA ") end),
        sync_status_label: (.sync_status | sentence_label)
      }]
    } end
  | .loader_warnings_anomalous = warnings_to_show
  | .notices = notices;
