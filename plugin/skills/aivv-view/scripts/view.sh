#!/usr/bin/env bash
# Entry point of the report viewer. `--help` lists what it can do.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/_lib.sh"

STATE_DIR=""
DUPLICATE_STATE_DIR=0
REVIEW_ID=""
REVIEW_FILE=""
MODE=""
ALL_REVIEWS=0
OUTPUT=""
OPEN=0
INBOX=0
STORAGE_CONTEXT=()

fail() {
  echo "aivv-view: $2" >&2
  exit "$1"
}

storage() {
  node "$SCRIPT_DIR/storage.mjs" "$RUNTIME_ROOT" "$@" ${STORAGE_CONTEXT[@]+"${STORAGE_CONTEXT[@]}"}
}

# Where this project has reviews from before it was moved and, with `earlier`, where an earlier folder at its path has some.
elsewhere() {
  if [ "$SCOPE" = history ]; then storage elsewhere "$@"; fi
}

none_found() {
  echo "aivv-view: $1$(elsewhere earlier)" >&2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --state-dir|--review-file|--review-id|--storage-context|-o)
      [ -n "${2:-}" ] || fail 64 "$1 needs a value."
      case "$1" in
        --state-dir)
          if [ -n "$STATE_DIR" ]; then DUPLICATE_STATE_DIR=1; fi
          STATE_DIR="$2" ;;
        --review-file)
          [ -z "$REVIEW_FILE" ] || fail 64 "--review-file may be specified only once."
          REVIEW_FILE="$2" ;;
        --review-id)
          [ -z "$REVIEW_ID" ] || fail 64 "a review ID may be specified only once."
          REVIEW_ID="$2" ;;
        --storage-context) STORAGE_CONTEXT=(--storage-context "$2") ;;
        -o) OUTPUT="$2" ;;
      esac
      shift 2 ;;
    --json|--summary|--tui|--html) MODE="${MODE:+$MODE }${1#--}"; shift ;;
    --browser|--list) MODE="${MODE:+$MODE }${1#--}"; ALL_REVIEWS=1; shift ;;
    --inbox) INBOX=1; shift ;;
    --open)  OPEN=1; shift ;;
    --help|-h)
      cat <<EOF
Usage: /aivv-view [<review-id>] [options]          in an agent
       bash $0 [<review-id>] [options]          in a terminal

<review-id> is a review ID or its first characters, for example 2026-12-04.
Without it, the newest review is used.

One review:
  --summary            plain text
  --tui                interactive list in the terminal; needs fzf
  --html               HTML report in one file that works offline
  --json               the data behind the other views
  --inbox              serve a local page on which findings can be selected for /aivv-fix
Every review:
  --browser            HTML page with every review; with -o it also writes one report per review
  --list               JSON list with ID, date, lens, status and number of findings
Output:
  -o <file>            with --html or --browser: write to this file instead of stdout
  --open               with --html or --browser: write a file and open it in the default browser;
                       without -o the file goes to this project's private report folder
Where to read:
  --review-id <id>     same as <review-id>
  --review-file <file> read this review, with the records saved next to it. Its path must not contain a newline.
  --state-dir <dir>    read the records in this directory instead of this project's
  --storage-context <file>  use this saved storage context
Other:
  --help

Without options, output to a terminal opens the findings browser (or, with a <review-id>, the
interactive list); output to a pipe or a file is JSON.

Exit codes: 0 done; 64 wrong usage; 65 review not found or not readable; 70 more than one review
matches; 127 jq or Node.js is missing.
EOF
      exit 0 ;;
    -*) fail 64 "unknown flag '$1'. Run it with --help to see the flags." ;;
    *)
      [ -z "$REVIEW_ID" ] || fail 64 "unexpected argument '$1'. Give one review ID."
      REVIEW_ID="$1"
      shift ;;
  esac
done

if [ -n "$REVIEW_FILE" ] && { [ -n "$REVIEW_ID" ] || [ "$ALL_REVIEWS" = 1 ] || [ "$INBOX" = 1 ]; }; then
  fail 64 "--review-file cannot be combined with a review ID, --list, --browser, or --inbox."
fi
if [ -n "$REVIEW_FILE" ] && [ "$DUPLICATE_STATE_DIR" = 1 ]; then
  fail 64 "--state-dir may be specified only once with --review-file."
fi
if [[ "$MODE" == *" "* ]]; then
  fail 64 "--${MODE// / and --} cannot be combined. Use one of them."
fi
if [ -n "$REVIEW_ID" ] && [ "$ALL_REVIEWS" = 1 ]; then
  fail 64 "--list and --browser show every review. Leave out the review ID, or use --html for one review."
fi
if [ "$INBOX" = 1 ] && { [ -n "$MODE" ] || [ -n "$OUTPUT" ] || [ "$OPEN" = 1 ]; }; then
  fail 64 "--inbox serves one review and cannot be combined with another output mode, -o, or --open."
fi
if [ -n "$OUTPUT" ] && [ "$MODE" != html ] && [ "$MODE" != browser ]; then
  fail 64 "-o needs --html or --browser."
fi
[ ! -d "$OUTPUT" ] || fail 64 "-o needs a file, but '$OUTPUT' is a folder."
if [ "$OPEN" = 1 ] && [ "$MODE" != html ] && [ "$MODE" != browser ]; then
  fail 64 "--open needs --html or --browser."
fi

require_jq
RUNTIME_ROOT="$(aivv_view_runtime_root "$SCRIPT_DIR")"
SCOPE=explicit
if [ -n "$REVIEW_FILE" ]; then
  [ -f "$REVIEW_FILE" ] || fail 65 "review file '$REVIEW_FILE' not found."
  # Bind the review and its companions to the same physical source, even when
  # an alias hides the archive/ component or the review file itself is a link.
  resolved="$(storage canonical-review "$REVIEW_FILE" "$STATE_DIR")" || exit $?
  REVIEW_FILE="${resolved%%$'\n'*}"
  source_dir="${resolved#*$'\n'}"
  if [ -n "$STATE_DIR" ] && { [ ! -d "$STATE_DIR" ] || [ ! "$STATE_DIR" -ef "$source_dir" ]; }; then
    fail 64 "--state-dir '$STATE_DIR' does not match the source store of --review-file: '$source_dir'."
  fi
  STATE_DIR="$source_dir"
elif [ -z "$STATE_DIR" ]; then
  # jq ends lines with CR LF on Windows. With -j it writes no line end, so no CR stays in the value.
  STATE_DIR="$(storage context | jq -j .state_dir)" || exit $?
  SCOPE=history
fi

if [ "$INBOX" = 0 ] && [ -z "$MODE" ] && [ -z "$REVIEW_ID$REVIEW_FILE" ] && [ -t 1 ]; then
  MODE=browser
  OPEN=1
fi

if [ "$MODE" = list ]; then
  list="$(storage list "$STATE_DIR" "$SCOPE")" || exit $?
  printf '%s\n' "$list"
  if [ "$list" = "[]" ]; then none_found "no reviews found in $STATE_DIR. Run /aivv first."
  else
    other="$(elsewhere)" || exit $?
    if [ -n "$other" ]; then echo "aivv-view:$other" >&2; fi
  fi
  exit 0
fi

if [ "$MODE" = browser ]; then
  if [ "$OPEN" = 1 ] && [ -z "$OUTPUT" ]; then OUTPUT="$(storage cache)/browser.html" || exit $?; fi
  browser_args=(--state-dir "$STATE_DIR")
  if [ "$SCOPE" = history ]; then browser_args+=(--history ${STORAGE_CONTEXT[@]+"${STORAGE_CONTEXT[@]}"}); fi
  if [ -n "$OUTPUT" ]; then browser_args+=(--output "$OUTPUT"); fi
  bash "$SCRIPT_DIR/view-browser.sh" "${browser_args[@]}"
  if [ "$OPEN" = 1 ]; then open_report "$OUTPUT"; fi
  exit 0
fi

if [ -n "$REVIEW_FILE" ]; then
  selected="$REVIEW_FILE"
elif [ -n "$REVIEW_ID" ]; then
  selected="$(storage reviews "$STATE_DIR" "$SCOPE" "$REVIEW_ID")" || exit $?
  [ -n "$selected" ] || { none_found "no review matches prefix '$REVIEW_ID' in $STATE_DIR. --list shows every review; --state-dir <dir> reads another store."; exit 65; }
  if [[ "$selected" == *$'\n'* ]]; then
    echo "aivv-view: more than one review starts with '$REVIEW_ID':" >&2
    printf '%s\n' "$selected" | sed -E 's|^.*[/\\]review-(.*)\.json$|  \1|' >&2
    exit 70
  fi
else
  selected="$(storage latest "$STATE_DIR" "$SCOPE")" || exit $?
  [ -n "$selected" ] || { none_found "no reviews found in $STATE_DIR. Run /aivv first."; exit 65; }
fi

# A review from an older store is joined only with the records in that store.
SOURCE_DIR="$STATE_DIR"
if [ "$SCOPE" = history ]; then
  SOURCE_DIR="$(dirname "$selected")"
  if [ "$(basename "$SOURCE_DIR")" = archive ]; then SOURCE_DIR="$(dirname "$SOURCE_DIR")"; fi
fi
SELECTED=(--file "$selected" --fix-dir "$SOURCE_DIR")

if [ "$INBOX" = 1 ]; then
  exec node "$RUNTIME_ROOT/tools/aivv-action-inbox.mjs" serve ${STORAGE_CONTEXT[@]+"${STORAGE_CONTEXT[@]}"} \
    --review-file "$selected" \
    --state-dir "$STATE_DIR" \
    --fix-dir "$SOURCE_DIR" \
    --wont-fix "$SOURCE_DIR/wont-fix-registry.json" \
    --html-script "$SCRIPT_DIR/view-html.sh"
fi

if [ -z "$MODE" ]; then
  if [ ! -t 1 ]; then MODE=json
  elif command -v fzf >/dev/null 2>&1; then MODE=tui
  else MODE=summary; fi
fi
if [ "$MODE" = tui ] && ! require_fzf; then
  echo "aivv-view: falling back to --summary." >&2
  MODE=summary
fi

case "$MODE" in
  json) exec bash "$SCRIPT_DIR/view-loader.sh" "${SELECTED[@]}" ;;
  tui)  exec bash "$SCRIPT_DIR/view-tui.sh" "${SELECTED[@]}" ;;
  html)
    if [ "$OPEN" = 1 ] && [ -z "$OUTPUT" ]; then OUTPUT="$(storage cache)/$(basename "$selected" .json).html" || exit $?; fi
    if [ -n "$OUTPUT" ]; then SELECTED+=(--output "$OUTPUT"); fi
    bash "$SCRIPT_DIR/view-html.sh" "${SELECTED[@]}"
    if [ "$OPEN" = 1 ]; then open_report "$OUTPUT"; fi ;;
  summary)
    bash "$SCRIPT_DIR/view-loader.sh" "${SELECTED[@]}" \
      | jq -r -L "$SCRIPT_DIR" 'include "text"; include "humanize"; humanize | summary' ;;
esac
