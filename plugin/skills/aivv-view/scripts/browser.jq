# The page that lists every review. It shares its style and script with the report of one review.
include "humanize";
include "report";

# Findings by state, for example "Open: 3". The input is a list of `evidence_state` values.
def state_chips:
  group_by(.)[] | .[0] as $state | "\($state | state_label): \(length)" | chip("status-\($state)");

def needs_attention:
  .review_meta.unfinished_sentence != null or any(.findings[] | ., .sub_findings[]; settled | not);

# One review. $href leads to its report, which `--browser -o` writes next to the page.
def review_card($href):
  def link($to; $content): if $href == null then $content else "<a href=\"\($href | text)\($to | text)\">\($content)</a>" end;
  .review_meta as $meta
  | "<article class=\"card review\"\(attributes(["data-search", joined(.findings[].resolution | .root_cause, .changes[]?[]; " ")]))\(if needs_attention then " data-attention" else "" end)>",
    "<h2>\(link(""; "\($meta.lens_label // "Review" | text): \(count_label)"))</h2>",
    "<div class=\"card-subtitle\">\(joined(($meta.ran_at_label, $meta.review_mode_label | recorded | text), "<code>\(.review_id | text)</code>"; " · "))</div>",
    (.review_scope.final_scope | recorded | "<p class=\"scope\" dir=\"auto\">\(text)</p>"),
    ([(.findings | group_by(severity_rank)[] | "<span class=\"badge \(.[0].severity_class)\">\(length) \(.[0].severity_class | ascii_upcase)</span>"),
      ([.findings[].evidence_state] | state_chips)]
      | select(. != []) | "<div class=\"card-badges\">\(join(" "))</div>"),
    ($meta.unfinished_sentence | values | "<p class=\"unfinished\">\(text)</p>"),
    (.notices | select(. != []) | "<ul class=\"muted\">", (.[] | "<li dir=\"auto\">\(text)</li>"), "</ul>"),
    (select($href == null and $meta.status != "unreadable") | "<p class=\"muted\">Open it with <code>/aivv-view \(.review_id | text) --html --open</code></p>"),
    (.findings | select(. != []) | with_anchors | sort_by(severity_rank)
      | "<details><summary>Show the \(count(length; "finding"; "findings"))</summary><ul class=\"records\">",
        (.[] | "<li><span class=\"card-badges\"><span class=\"badge \(.severity_class)\">\(.severity | text)</span><span class=\"badge\">\(.f_id_display.primary | text)</span>\([status_chips] | join(""))</span>",
          "<div dir=\"auto\">\(link("#\(.anchor)"; .summary | text))</div>",
          "<div class=\"card-subtitle\">\(.place_label | recorded | "<code>\(text)</code>")</div></li>"),
        "</ul></details>"),
    "</article>";

# Reads one envelope per input. With $linked, first prints {name, html} for the report of each
# review; the page itself comes last, with the name null.
# $elsewhere: a sentence about reviews in another place, or nothing.
def browser($assets; $directory; $linked; $back_href; $elsewhere):
  foreach (inputs, null) as $envelope ({cards: [], states: [], damaged: []};
    if $envelope == null then
      .print = {name: null, html: (
        (.cards | length) as $n
        | count($n; "review"; "reviews") as $title
        | html_page($assets; "AIVV: \($title)"; "";
            "<h1>\($title), \(count(.states | length; "finding"; "findings"))</h1>",
            "<div class=\"card-badges\">\([.states | state_chips] | join(" "))</div>",
            (select($n > 0) | filter_row("reviews"; $n; empty; ["needs-attention", "[data-attention]", "Only reviews that need attention"]));
            (.damaged | unique + [$elsewhere | select($n > 0 and . != "") | ltrimstr(" ")] | notes),
            (.cards | sort_by(.started) | reverse[] | .html),
            (if $n == 0 then "<section class=\"panel\"><h2>No reviews yet</h2><p>There are none in <code>\($directory | text)</code>. Run <code>/aivv</code> to make one.\($elsewhere | text)</p></section>"
             else "<p id=\"no-match\" class=\"panel\" hidden>No reviews match.</p>" end))
      )}
    else
      # A record that cannot be shown costs only its own report.
      ($envelope | try humanize catch ($envelope | {review_id, source_file, findings: [], review_meta: {status: "unreadable"}, loader_warnings: []} | humanize)) as $review
      | ($review.source_file | sub("^.*[/\\\\]"; "") | sub("\\.json$"; "") | gsub("[^A-Za-z0-9_.-]+"; "-") + ".html") as $name
      | (if $linked and $review.review_meta.status != "unreadable" then ($review | try report($assets; {$back_href}) catch null) else null end) as $html
      # Damage to a record of the whole store is told once, above the list.
      | ([$review.loader_warnings_anomalous[] | select(.scope == "store") | .sentence]) as $damaged
      | .damaged += $damaged
      | .states += [$review.findings[].evidence_state]
      | .cards += [{
          # Its own time, or else the time in its ID.
          started: (($review.review_meta.invoked_at | select(epoch != null)) // ($review.review_id | tostring | sub("T(?<h>..)-(?<m>..)-(?<s>..)-.*"; "T\(.h):\(.m):\(.s)"))),
          html: ($review | .notices -= $damaged | [review_card(if $html == null then null else "reviews/\($name)" end)] | join("\n"))
        }]
      | .print = (if $html == null then null else {$name, $html} end)
    end;
    .print // empty);
