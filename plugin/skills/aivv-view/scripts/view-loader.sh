#!/usr/bin/env bash
# Print saved reviews as canonical envelopes, one JSON line each, joined with their fix sessions,
# decisions and dismissed findings.
#   view-loader.sh --file <review.json> [--fix-dir <dir>] [--wont-fix <registry.json>]
#   view-loader.sh --state-dir <dir> [--history] [--storage-context <file>]    # every review
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/_lib.sh"
require_jq
runtime_root="$(aivv_view_runtime_root "$SCRIPT_DIR")"
node "$SCRIPT_DIR/storage.mjs" "$runtime_root" load "$@" \
  | jq -c -L "$SCRIPT_DIR" 'include "loader"; envelopes'
