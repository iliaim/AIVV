#!/usr/bin/env bash
# Print or write the HTML report of one review: one file that works offline.
#   view-html.sh --file <review.json> [--fix-dir <dir>] [--wont-fix <registry.json>] [--output <file>]
# The Action Inbox adds --action-endpoint and sets AIVV_ACTION_TOKEN, so that the page can send it
# the selected findings. Other users of the computer can see arguments, so the token is not one.
set -euo pipefail
umask 077
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/_lib.sh"

REVIEW_FILE=""
LOADER_ARGS=()
OUTPUT=""
ACTION_ENDPOINT=""
while [ $# -gt 0 ]; do
  [ $# -gt 1 ] || { echo "view-html: '$1' is not a flag with a value" >&2; exit 64; }
  case "$1" in
    --file) REVIEW_FILE="$2"; LOADER_ARGS+=("$1" "$2") ;;
    --fix-dir|--wont-fix) LOADER_ARGS+=("$1" "$2") ;;
    --output|-o) OUTPUT="$2" ;;
    --action-endpoint) ACTION_ENDPOINT="$2" ;;
    *) echo "view-html: unknown flag '$1'" >&2; exit 64 ;;
  esac
  shift 2
done

[ -n "$REVIEW_FILE" ] || { echo "view-html: --file is required" >&2; exit 64; }
if [ -n "$ACTION_ENDPOINT" ]; then
  [[ "$ACTION_ENDPOINT" =~ ^http://127\.0\.0\.1:[0-9]+/v1/remediation-requests$ ]] \
    || { echo "view-html: --action-endpoint must be a loopback Action Inbox endpoint" >&2; exit 64; }
  [[ "${AIVV_ACTION_TOKEN:-}" =~ ^[0-9a-f]{64}$ ]] \
    || { echo "view-html: AIVV_ACTION_TOKEN must be a 32-byte hexadecimal capability" >&2; exit 64; }
fi

envelope="$(bash "$SCRIPT_DIR/view-loader.sh" "${LOADER_ARGS[@]}")" || exit $?
# jq can quote the record in its errors, and a record can hold secrets, so its own words stay out.
page="$(printf '%s' "$envelope" | render_html \
  'humanize | report($assets; if $endpoint == "" then {} else {$endpoint, token: env.AIVV_ACTION_TOKEN} end)' \
  --arg endpoint "$ACTION_ENDPOINT" 2>/dev/null)" || {
  echo "aivv-view: could not make the report of '$REVIEW_FILE'. --json shows the saved data." >&2
  exit 1
}

if [ -z "$OUTPUT" ]; then
  printf '%s\n' "$page"
else
  mkdir -p "$(dirname "$OUTPUT")"
  printf '%s\n' "$page" > "$OUTPUT"
  echo "aivv-view: report written to $OUTPUT" >&2
fi
