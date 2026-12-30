#!/usr/bin/env bash
# Interactive list of one review's findings. view.sh starts it with the arguments of view-loader.sh.
# For each key, fzf runs this script again with a `--_` command and the row number of the finding;
# those runs read the loaded review from AIVV_TUI_TMPDIR.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SELF="$SCRIPT_DIR/view-tui.sh"
source "$SCRIPT_DIR/_lib.sh"

view() { jq -r -L "$SCRIPT_DIR" "$@" "$AIVV_TUI_TMPDIR/findings.json"; }
# One value without a line end: jq writes CR LF on Windows, and the CR would become a part of the value.
value() { view -j "$@"; }
finding_field() { value --argjson row "$1" ".findings[\$row].$2 // empty"; }

case "${1:-}" in
  --_list)
    read -r show_polish group_by < "$AIVV_TUI_TMPDIR/list-options"
    view --arg polish "$show_polish" --arg group_by "$group_by" '
      include "text"; include "humanize";
      .findings | to_entries
      | map(select($polish == "show" or .value.severity != "POLISH"))
      | sort_by(.value | {severity: severity_rank, file: .place_label, lens, rule: .rule_id}[$group_by] // "~" | tostring)[]
      | [.key, (.value.severity, .value.summary, .value.status_label, .value.place_label // "" | clean | gsub("\\s+"; " "))]
      | @tsv'
    exit ;;

  --_preview)
    view --argjson row "$2" 'include "text"; include "humanize"; .findings[$row] | finding_card'
    exit ;;

  --_open-editor)
    file="$(finding_field "$2" file)"
    line="$(finding_field "$2" line)"
    [ -n "$file" ] || exit 0
    # Paths in a review start at the reviewed project, not at the current folder.
    project="$(value '.review_scope.target_project | strings')"
    if [[ "$file" != /* ]] && [ -d "$project" ]; then file="$project/$file"; fi
    # The record may come from the reviewed project, and vi runs "+text" and "-ctext" as commands.
    if [[ "$line" =~ ^[0-9]+ ]]; then line="${BASH_REMATCH[0]}"; else line=""; fi
    case "$file" in [-+]*) file="./$file" ;; esac
    # $EDITOR can hold arguments, for example "code --wait".
    read -ra editor <<< "${EDITOR:-vi}"
    [ -n "$line" ] || exec "${editor[@]}" "$file"
    case "${editor[0]##*/}" in
      code|code-insiders|codium|cursor|windsurf) exec "${editor[@]}" --goto "$file:$line" ;;
      subl|sublime_text) exec "${editor[@]}" "$file:$line" ;;
      *) exec "${editor[@]}" "+$line" "$file" ;;
    esac ;;

  --_open-rule)
    read -ra pager <<< "${PAGER:-less}"
    rule_id="$(finding_field "$2" rule_id)"
    standards="$(aivv_view_runtime_root "$SCRIPT_DIR")/.aivv/standards"
    file=""
    if [ -n "$rule_id" ]; then file="$(grep -rlF -- "### $rule_id" "$standards" | head -1 || true)"; fi
    if [ -n "$file" ]; then exec "${pager[@]}" "$file"; fi
    echo "This finding names no rule from $standards." | "${pager[@]}"
    exit ;;

  --_toggle-polish|--_next-group)
    read -r show_polish group_by < "$AIVV_TUI_TMPDIR/list-options"
    if [ "$1" = --_toggle-polish ]; then
      if [ "$show_polish" = show ]; then show_polish=hide; else show_polish=show; fi
    else
      case "$group_by" in
        severity) group_by=file ;;
        file) group_by=lens ;;
        lens) group_by=rule ;;
        *) group_by=severity ;;
      esac
    fi
    echo "$show_polish $group_by" > "$AIVV_TUI_TMPDIR/list-options"
    exit ;;
esac

AIVV_TUI_TMPDIR="$(mktemp -d)"
export AIVV_TUI_TMPDIR
trap 'rm -rf "$AIVV_TUI_TMPDIR"' EXIT
echo "hide severity" > "$AIVV_TUI_TMPDIR/list-options"
bash "$SCRIPT_DIR/view-loader.sh" "$@" \
  | jq -L "$SCRIPT_DIR" 'include "humanize"; humanize' > "$AIVV_TUI_TMPDIR/findings.json"

if [ "$(value '.findings | length')" = 0 ]; then
  view 'include "text"; include "humanize"; summary'
  exit 0
fi

header="$(view '
  include "text"; include "humanize";
  ([.findings[] | select(.severity == "POLISH")] | length) as $polish
  | (.review_meta.unfinished_sentence, .notices[] | values | "! " + clean),
    "\(.review_meta.lens_label // "Review" | clean) · \(count_label)",
    (select($polish > 0) | "\($polish) POLISH, hidden at first (Ctrl-T)"),
    "Enter opens the file · Esc quits",
    "Tab scrolls the text on the right",
    "Ctrl-G groups by file, lens, rule",
    "Ctrl-R opens the rule"')"

bash "$SELF" --_list | fzf \
  --no-sort \
  --tabstop 10 \
  --header "$header" \
  --delimiter $'\t' \
  --with-nth "2.." \
  --preview "bash '$SELF' --_preview {1}" \
  --preview-window "right:55%:wrap" \
  --bind "enter:execute(bash '$SELF' --_open-editor {1})" \
  --bind "ctrl-t:execute-silent(bash '$SELF' --_toggle-polish)+reload(bash '$SELF' --_list)" \
  --bind "ctrl-g:execute-silent(bash '$SELF' --_next-group)+reload(bash '$SELF' --_list)" \
  --bind "ctrl-r:execute(bash '$SELF' --_open-rule {1})" \
  --bind "tab:preview-down" \
  --bind "shift-tab:preview-up" \
  || true  # fzf exits non-zero on Esc
