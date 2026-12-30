#!/usr/bin/env bash
# Print or write the page that lists every review. With --output it also writes the report of each
# review to a reviews/ folder next to the page.
#   view-browser.sh --state-dir <dir> [--history] [--storage-context <file>] [--output <file>]
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/_lib.sh"

STATE_DIR=""
OUTPUT=""
LOADER_ARGS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --history) LOADER_ARGS+=("$1"); shift; continue ;;
  esac
  [ $# -gt 1 ] || { echo "view-browser: '$1' is not a flag with a value" >&2; exit 64; }
  case "$1" in
    --state-dir) STATE_DIR="$2"; LOADER_ARGS+=("$1" "$2") ;;
    --storage-context) LOADER_ARGS+=("$1" "$2") ;;
    --output|-o) OUTPUT="$2" ;;
    *) echo "view-browser: unknown flag '$1'" >&2; exit 64 ;;
  esac
  shift 2
done
[ -n "$STATE_DIR" ] || { echo "view-browser: --state-dir is required" >&2; exit 64; }

envelopes="$(bash "$SCRIPT_DIR/view-loader.sh" "${LOADER_ARGS[@]}")" || exit $?
elsewhere=""
if [[ " ${LOADER_ARGS[*]} " == *" --history "* ]]; then
  if [ -z "$envelopes" ]; then LOADER_ARGS=(earlier "${LOADER_ARGS[@]}"); fi
  elsewhere="$(node "$SCRIPT_DIR/storage.mjs" "$(aivv_view_runtime_root "$SCRIPT_DIR")" elsewhere "${LOADER_ARGS[@]}")" || exit $?
fi
draw() {
  printf '%s\n' "$envelopes" | render_html "$@" --arg directory "$STATE_DIR" --arg back "../$(basename "$OUTPUT")" --arg elsewhere "$elsewhere" -n 2>/dev/null
}
if [ -z "$OUTPUT" ]; then
  draw 'browser($assets; $directory; false; null; $elsewhere) | .html'
else
  mkdir -p "$(dirname "$OUTPUT")/reviews"
  draw 'browser($assets; $directory; true; $back; $elsewhere)' -c | node -e '
    const fs = require("fs"), path = require("path"), [output] = process.argv.slice(1);
    for (const line of fs.readFileSync(0, "utf8").split("\n").filter(Boolean)) {
      const { name, html } = JSON.parse(line);
      fs.writeFileSync(name ? path.join(path.dirname(output), "reviews", name) : output, `${html}\n`);
    }' "$OUTPUT"
fi || { echo "aivv-view: could not make the page of every review. --list and --json show the saved data." >&2; exit 1; }
if [ -n "$OUTPUT" ]; then echo "aivv-view: browser written to $OUTPUT" >&2; fi
