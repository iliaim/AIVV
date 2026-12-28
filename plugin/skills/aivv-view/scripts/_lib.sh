# Shared helpers for the viewer scripts. Set SCRIPT_DIR, then source this file.
AIVV_VIEWER_VERSION="0.2.0"

aivv_view_runtime_root() {
  local script_dir="${1:-}"
  local skill_dir="${2:-}"
  local runtime_root_helper=""

  if [ -z "$script_dir" ]; then
    echo "aivv-view: runtime-root resolution requires the script directory." >&2
    return 64
  fi
  if [ -z "$skill_dir" ]; then
    skill_dir="$script_dir/.."
  fi
  # Use the real path: node resolves "../.." without following a linked
  # skills folder, so a symlinked skill would miss its own installation.
  skill_dir="$(cd -P "$skill_dir" 2>/dev/null && pwd)" || return 1

  # Other tools set these names too. A folder without this resolver is not AIVV's, and the resolver
  # must not read its name either.
  [ -f "${CLAUDE_PLUGIN_ROOT:-}/.aivv/runtime-root.mjs" ] || unset CLAUDE_PLUGIN_ROOT
  [ -f "${PLUGIN_ROOT:-}/.aivv/runtime-root.mjs" ] || unset PLUGIN_ROOT

  local codex_home="${CODEX_HOME:-${HOME:-}/.codex}"
  if [ -n "${AIVV_ROOT:-}" ]; then
    runtime_root_helper="$AIVV_ROOT/.aivv/runtime-root.mjs"
  elif [ -n "${CLAUDE_PLUGIN_ROOT:-}" ]; then
    runtime_root_helper="$CLAUDE_PLUGIN_ROOT/.aivv/runtime-root.mjs"
  elif [ -n "${PLUGIN_ROOT:-}" ]; then
    runtime_root_helper="$PLUGIN_ROOT/.aivv/runtime-root.mjs"
  elif [ -n "${AIVV_RUNTIME_ROOT_HELPER:-}" ]; then
    runtime_root_helper="$AIVV_RUNTIME_ROOT_HELPER"
  elif [ -f "$skill_dir/../../plugin.json" ]; then
    runtime_root_helper="$skill_dir/../../.aivv/runtime-root.mjs"
  elif [ -d "$skill_dir/.aivv" ]; then
    runtime_root_helper="$skill_dir/.aivv/runtime-root.mjs"
  else
    runtime_root_helper="$codex_home/aivv-runtime/.aivv/runtime-root.mjs"
  fi

  if [ ! -f "$runtime_root_helper" ]; then
    echo "[AIVV] AIVV_INSTALLATION_INCOMPLETE: runtime-root resolver not found in the selected installation. Repair or reinstall this AIVV installation, restart the host, and retry in a new invocation." >&2
    return 3
  fi
  node "$runtime_root_helper" --preflight aivv-view "$skill_dir"
}

require_jq() {
  if ! command -v jq >/dev/null 2>&1; then
    cat >&2 <<'EOF'
aivv-view: the viewer needs jq 1.6 or later. Install it:

  macOS:           brew install jq
  Debian/Ubuntu:   sudo apt install jq
  Fedora/RHEL:     sudo dnf install jq
  Arch Linux:      sudo pacman -S jq
  Alpine:          apk add jq
  Windows:         winget install jq    (or `scoop install jq`, `choco install jq`)
  Other:           https://jqlang.github.io/jq/download/

Verify after install:
  jq --version     # should print "jq-1.6" or later

Then run `/aivv-view` again.
EOF
    exit 127
  fi

  local jq_ver
  jq_ver=$(jq --version 2>/dev/null | sed -E 's/^jq-//; s/[^0-9.].*$//')
  local major minor
  major=$(echo "$jq_ver" | cut -d. -f1)
  minor=$(echo "$jq_ver" | cut -d. -f2)
  if [ "$major" -lt 1 ] || { [ "$major" -eq 1 ] && [ "$minor" -lt 6 ]; }; then
    cat >&2 <<EOF
aivv-view: found jq $jq_ver, but the viewer needs jq 1.6 or later.
Upgrade jq (https://jqlang.github.io/jq/download/), then run \`/aivv-view\` again.
EOF
    exit 127
  fi
}

require_fzf() {
  if ! command -v fzf >/dev/null 2>&1; then
    cat >&2 <<'EOF'
aivv-view: the interactive view needs fzf 0.21 or later. Install it:
  macOS:         brew install fzf
  Debian/Ubuntu: sudo apt install fzf
  Fedora/RHEL:   sudo dnf install fzf
  Arch Linux:    sudo pacman -S fzf
  Alpine:        apk add fzf
  Other:         https://github.com/junegunn/fzf#installation
EOF
    return 1
  fi

  local fzf_ver major minor
  fzf_ver=$(fzf --version 2>/dev/null | sed -E 's/^([0-9]+\.[0-9]+).*/\1/')
  major=$(echo "$fzf_ver" | cut -d. -f1)
  minor=$(echo "$fzf_ver" | cut -d. -f2)
  if [ -z "$major" ] || { [ "$major" -eq 0 ] && [ "$minor" -lt 21 ]; }; then
    echo "aivv-view: found fzf ${fzf_ver:-of unknown version}, but the interactive view needs fzf 0.21 or later. Upgrade it: https://github.com/junegunn/fzf#installation" >&2
    return 1
  fi
  return 0
}

open_report() {
  local report_path="${1:-}"
  if [ -z "$report_path" ]; then
    echo "aivv-view: open_report requires a report path." >&2
    return 64
  fi

  if [ "${AIVV_QUIET:-0}" = "1" ] || [ "${AIVV_HEADLESS:-0}" = "1" ]; then
    return 0
  fi

  if [ "${CI:-}" = "true" ]; then
    return 0
  fi

  if [[ "${OSTYPE:-}" == linux* ]] && [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then
    return 0
  fi

  if command -v open >/dev/null 2>&1; then
    open "$report_path" >/dev/null 2>&1 && return 0
  fi
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$report_path" >/dev/null 2>&1 && return 0
  fi
  if command -v powershell.exe >/dev/null 2>&1; then
    powershell.exe -NoProfile -Command 'Start-Process -LiteralPath $args[0]' "$report_path" >/dev/null 2>&1 && return 0
  fi
  if command -v powershell >/dev/null 2>&1; then
    powershell -NoProfile -Command 'Start-Process -LiteralPath $args[0]' "$report_path" >/dev/null 2>&1 && return 0
  fi

  echo "aivv-view: could not open '$report_path'. Open it yourself." >&2
  return 0
}

# render_html <program> [jq arguments]: jq with the parts of an HTML page in $assets.
render_html() {
  local program="$1"
  shift
  jq -r -L "$SCRIPT_DIR" \
    --rawfile css "$SCRIPT_DIR/../templates/report.css" \
    --rawfile js "$SCRIPT_DIR/../templates/report.js" \
    --arg version "$AIVV_VIEWER_VERSION" \
    "$@" \
    'include "humanize"; include "report"; include "browser"; {$css, $js, $version} as $assets | '"$program"
}
