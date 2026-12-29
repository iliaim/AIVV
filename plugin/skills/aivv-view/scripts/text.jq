# Plain text for the terminal, from a humanized envelope. `--summary` and the preview of `--tui`
# show the same card for a finding.
include "humanize";

# Record text can hold control characters that a terminal would obey. Further lines are indented.
def clean($indent):
  tostring | explode
  | map(if . == 10 or (. >= 32 and . < 127) or . >= 160 then . else 32 end)
  | implode | gsub("\n+"; "\n" + $indent);
def clean: clean("  ");

def finding_card:
  def item: (joined((.label, .ref, .text); ": ") | clean("    "))
    + (.excerpt | if . == null or . == "" then "" else "\n      " + (tostring | gsub("\t"; "    ") | clean("      ")) end);
  [
    "\(.severity | clean) \(.f_id_display.primary // "" | clean) · \([.status_label, cautions[]] | join(" · "))",
    "  \(.summary | clean)",
    (.place_label | recorded | "  \(clean)"),
    # A first item without a label goes on the line of the title.
    (card_parts[]
      | "  \(.title):" + ([.items | to_entries[] | (if .key == 0 and .value.label == null and .value.ref == null then " " else "\n    " end) + (.value | item)] | join("")))
  ]
  | join("\n");

def summary:
  .review_meta as $meta
  | (.findings | length) as $total
  | [
      ($meta.unfinished_sentence | values | "  \(.)\n"),
      "  Lens:          \($meta.lens_label // "not recorded" | clean) · \(count_label)",
      (.review_scope.final_scope | recorded | "  Scope:         \(clean)"),
      ($meta.left_out_label | recorded | "  Left out:      \(clean)"),
      "  Ran:           \($meta.ran_at_label // "not recorded" | clean)\($meta.duration_label | if . == null then "" else " · took \(.)" end)",
      "  Reviewed by:   \($meta.review_mode_label // "not recorded" | clean)",
      "  Review ID:     \(.review_id // "not recorded" | clean)",
      "",
      (select(.notices != []) | "  Heads up:", (.notices[] | "    · \(clean("      "))"), ""),
      (select($total > 0)
        | "  By severity:",
          (.findings | group_by(severity_rank)[] | "    ● \(.[0].severity | clean) · \(length)  \(.[0].severity_desc)"),
          "",
          (.findings | sort_by(severity_rank)[] | finding_card, "")),
      (select($total == 0 and $meta.unfinished_sentence == null) | "  No findings.", ""),
      ($meta.in_words | select(. != []) | "  \(in_words_title):", (.[] | "    \(joined(.by, .text; ": ") | clean("    "))"), ""),
      (select($meta.based_on != []) | "  What the review is based on:", ($meta.based_on[] | "    · \(clean("      "))"), ""),
      "  Other views: --html, --json, and --list for every review."
    ]
  | join("\n");
