#!/usr/bin/env bash
set -euo pipefail

scope="user"
force="false"
agents_only="false"
remove_legacy_methodology="false"
keep_backups=""
keep_backups_set="false"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --scope)
      if [ "$#" -lt 2 ]; then
        echo "--scope requires a value (user or project)" >&2
        exit 2
      fi
      scope="$2"
      shift 2
      ;;
    --scope=*)
      scope="${1#*=}"
      shift
      ;;
    --force)
      force="true"
      shift
      ;;
    --agents-only)
      agents_only="true"
      shift
      ;;
    --keep-backups)
      if [ "$#" -lt 2 ]; then
        echo "--keep-backups requires a positive integer (>= 1)" >&2
        exit 2
      fi
      keep_backups="$2"
      keep_backups_set="true"
      shift 2
      ;;
    --keep-backups=*)
      keep_backups="${1#*=}"
      keep_backups_set="true"
      shift
      ;;
    --remove-legacy-methodology)
      remove_legacy_methodology="true"
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: scripts/install-codex.sh [--scope user|project] [--force] [--agents-only] [--keep-backups N] [--remove-legacy-methodology]

Installs AIVV for Codex by copying skills and subagent TOML files.
Use --agents-only to install only agents/aivv-reviewer.toml and
agents/aivv-investigator.toml (for native Codex plugin users).
Use --keep-backups N (integer >= 1) to prune older verified AIVV backup
directories under the selected Codex root after replacement succeeds.
Default scope is user, using CODEX_HOME when set and ~/.codex otherwise.
Existing AIVV destinations are never replaced without --force. With --force,
the current destinations are backed up under the selected Codex root first.
EOF
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

if [ "$scope" != "user" ] && [ "$scope" != "project" ]; then
  echo "--scope must be user or project" >&2
  exit 2
fi

if [ "$agents_only" = "true" ] && [ "$remove_legacy_methodology" = "true" ]; then
  echo "--agents-only cannot be used with --remove-legacy-methodology" >&2
  exit 2
fi

if [ "$keep_backups_set" = "true" ] && ! [[ "$keep_backups" =~ ^[1-9][0-9]*$ ]]; then
  echo "--keep-backups must be a positive integer (>= 1)" >&2
  exit 2
fi

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/.." && pwd)"
plugin_source_root="${AIVV_PLUGIN_SOURCE_ROOT:-${repo_root}/plugin}"
# Use the installer's own requirements, including for an overridden source.
runtime_root_helper="${repo_root}/plugin/.aivv/runtime-root.mjs"

if [ ! -d "$plugin_source_root/skills" ] || [ ! -d "$plugin_source_root/.aivv" ]; then
  echo "AIVV plugin source root is incomplete: $plugin_source_root" >&2
  exit 1
fi

required_source_dirs=(
  "${plugin_source_root}/skills/aivv"
  "${plugin_source_root}/skills/aivv-fix"
  "${plugin_source_root}/skills/aivv-calibrate"
  "${plugin_source_root}/skills/aivv-view"
  "${plugin_source_root}/skills/methodology"
  "${plugin_source_root}/.aivv"
  "${plugin_source_root}/skills"
  "${plugin_source_root}/tools"
)
required_source_files=(
  "${plugin_source_root}/.aivv/prompts/reviewer-role.md"
  "${plugin_source_root}/.aivv/prompts/investigator-role.md"
)
for source in "${required_source_dirs[@]}"; do
  if [ ! -d "$source" ]; then
    echo "Missing AIVV source directory: $source" >&2
    exit 1
  fi
done
for source in "${required_source_files[@]}"; do
  if [ ! -f "$source" ]; then
    echo "Missing AIVV source file: $source" >&2
    exit 1
  fi
  if grep -q "'''" "$source"; then
    echo "Cannot embed triple-single-quote sequence in TOML developer_instructions: $source" >&2
    exit 1
  fi
done

node "$runtime_root_helper" --preflight-install "$plugin_source_root" >/dev/null

if [ "$scope" = "user" ] && [ -n "${CODEX_HOME:-}" ]; then
  codex_root="$CODEX_HOME"
elif [ "$scope" = "user" ]; then
  codex_root="${HOME}/.codex"
else
  codex_root="${repo_root}/.codex"
fi
if [ -n "${AIVV_CODEX_ROOT_OVERRIDE:-}" ]; then
  codex_root="$AIVV_CODEX_ROOT_OVERRIDE"
fi

skills_dest="${codex_root}/skills"
agents_dest="${codex_root}/agents"
runtime_dest="${codex_root}/aivv-runtime"

skill_names=(aivv aivv-fix aivv-calibrate aivv-view aivv-methodology)
support_paths=(.aivv skills tools)
replacement_paths=()
if [ "$agents_only" != "true" ]; then
  for name in "${skill_names[@]}"; do
    replacement_paths+=("skills/${name}")
  done
  for rel_path in "${support_paths[@]}"; do
    replacement_paths+=("aivv-runtime/${rel_path}")
  done
fi
replacement_paths+=(
  "agents/aivv-reviewer.toml"
  "agents/aivv-investigator.toml"
)

path_exists() {
  [ -e "$1" ] || [ -L "$1" ]
}

conflicts=()
backup_paths=()
for rel_path in "${replacement_paths[@]}"; do
  destination="${codex_root}/${rel_path}"
  if path_exists "$destination"; then
    if [ "$force" = "true" ]; then
      backup_paths+=("${rel_path}")
    else
      conflicts+=("${destination}")
    fi
  fi
done

if [ "$force" = "true" ] && [ "$agents_only" != "true" ]; then
  legacy_paths=(
    "skills/.aivv|methodology.md"
    "skills/skills|aivv/SKILL.md"
    "skills/tools|dispatch.mjs"
  )
  for entry in "${legacy_paths[@]}"; do
    rel_path="${entry%%|*}"
    marker="${entry#*|}"
    destination="${codex_root}/${rel_path}"
    if path_exists "$destination" && path_exists "${destination}/${marker}"; then
      backup_paths+=("${rel_path}")
    fi
  done
fi

if [ "$agents_only" != "true" ] && [ "$remove_legacy_methodology" = "true" ] && path_exists "${skills_dest}/methodology"; then
  backup_paths+=("skills/methodology")
fi

if [ "${#conflicts[@]}" -gt 0 ]; then
  echo "Existing AIVV destinations found; no files were changed:" >&2
  for destination in "${conflicts[@]}"; do
    printf '  %s\n' "$destination" >&2
  done
  echo "Rerun with --force to back up and replace them." >&2
  exit 1
fi

copy_skill() {
  local source_name="$1"
  local dest_name="$2"
  local description="$3"
  local rename_frontmatter="$4"
  shift 4
  local deps=("$@")

  local source="${staged_runtime}/skills/${source_name}"
  local dest="${staging_root}/skills/${dest_name}"

  cp -R "$source" "$dest"
  cp -R "${staged_runtime}/.aivv" "${dest}/.aivv"

  if [ ! -f "${dest}/SKILL.md" ] || [ ! -f "${dest}/.aivv/runtime-root.mjs" ]; then
    echo "Incomplete staged Codex skill: $dest" >&2
    exit 1
  fi

  if [ "$rename_frontmatter" = "true" ]; then
    awk '
      BEGIN { done = 0 }
      /^name:[[:space:]]+methodology[[:space:]]*$/ && done == 0 {
        print "name: aivv-methodology"
        done = 1
        next
      }
      { print }
    ' "${dest}/SKILL.md" > "${dest}/SKILL.md.tmp"
    mv "${dest}/SKILL.md.tmp" "${dest}/SKILL.md"
  fi

  mkdir -p "${dest}/agents"
  {
    printf 'name: %s\n' "$dest_name"
    printf 'description: %s\n' "$description"
    printf 'invocation_policy: explicit\n'
    printf 'tool_dependencies:\n'
    for dep in "${deps[@]}"; do
      printf '  - %s\n' "$dep"
    done
  } > "${dest}/agents/openai.yaml"
}

remove_legacy_support_dir() {
  local dest="$1"
  local marker="$2"

  if [ ! -e "$dest" ]; then
    return
  fi

  if [ -e "${dest}/${marker}" ]; then
    rm -rf "$dest"
  else
    echo "Skipping non-AIVV-looking legacy support path: $dest" >&2
  fi
}

write_agent_toml() {
  local name="$1"
  local description="$2"
  local prompt_path="$3"
  local out_path="$4"

  if grep -q "'''" "$prompt_path"; then
    echo "Cannot embed triple-single-quote sequence in TOML developer_instructions: $prompt_path" >&2
    exit 1
  fi

  {
    printf 'name = "%s"\n' "$name"
    printf 'description = "%s"\n' "$description"
    printf 'sandbox_mode = "read-only"\n'
    printf "developer_instructions = '''\n"
    cat <<'EOF'
Read the portable role definition below and follow it exactly. You are running under Codex, not Claude Code.

Codex-specific constraints:
- You are read-only: do not edit, create, delete, move, or overwrite files.
- Use shell commands only for inspection, search, and git reads; never run commands that modify workspace state.
- Do not spawn subagents.
- If web browsing is required by the host policy, use primary sources and cite them in your result.
- Return the structured output requested by the portable role.

Portable role definition:

EOF
    cat "$prompt_path"
    printf "\n'''\n"
  } > "$out_path"
}

prune_verified_backups() {
  local root="$1"
  local keep="$2"
  local current_backup="$3"

  node -e '
    const fs = require("node:fs");
    const path = require("node:path");
    const [root, keepRaw, currentRaw] = process.argv.slice(1);
    const keep = Number(keepRaw);
    const current = currentRaw ? path.resolve(currentRaw) : "";
    const entries = fs.readdirSync(root);
    const verified = [];
    for (const name of entries) {
      if (!name.startsWith(".aivv-install-backup.") && !name.startsWith(".aivv-install-backup-")) {
        continue;
      }
      const fullPath = path.join(root, name);
      let stat;
      try {
        stat = fs.lstatSync(fullPath);
        if (!stat.isDirectory()) continue;
        if (!fs.lstatSync(path.join(fullPath, "README.txt")).isFile()) continue;
        if (!fs.lstatSync(path.join(fullPath, "previous")).isDirectory()) continue;
      } catch {
        continue;
      }
      verified.push({
        name,
        fullPath: path.resolve(fullPath),
        mtimeMs: stat.mtimeMs,
        isCurrent: Boolean(current && path.resolve(fullPath) === current),
      });
    }
    verified.sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
      return b.name.localeCompare(a.name);
    });
    for (const item of verified.slice(keep)) {
      fs.rmSync(item.fullPath, { recursive: true, force: true });
    }
  ' "$root" "$keep" "$current_backup"
}

# Assemble and validate the replacement before backing up or replacing live paths.
mkdir -p "$codex_root"
staging_root="$(mktemp -d "${codex_root}/.aivv-install-stage.XXXXXX")"
backup_root=""
swap_in_progress="false"
replaced_paths=()

cleanup() {
  local status=$?
  if [ "$status" -ne 0 ] && [ "$swap_in_progress" = "true" ] && [ "${#replaced_paths[@]}" -gt 0 ]; then
    echo "Install failed during replacement; attempting rollback" >&2
    for rel_path in "${replaced_paths[@]}"; do
      local dst="${codex_root}/${rel_path}"
      if [ -n "$backup_root" ] && path_exists "${backup_root}/previous/${rel_path}"; then
        rm -rf -- "$dst" 2>/dev/null || true
        mkdir -p "$(dirname "$dst")" 2>/dev/null || true
        cp -R -- "${backup_root}/previous/${rel_path}" "$dst" 2>/dev/null || echo "Failed to restore $dst from ${backup_root}/previous/${rel_path}" >&2
      elif path_exists "$dst"; then
        rm -rf -- "$dst" 2>/dev/null || true
      fi
    done
  fi
  rm -rf -- "$staging_root"
}
trap cleanup EXIT

staged_runtime="${staging_root}/aivv-runtime"
mkdir -p "${staging_root}/agents" "$staged_runtime"
if [ "$agents_only" != "true" ]; then
  mkdir -p "${staging_root}/skills"
fi

for rel_path in "${support_paths[@]}"; do
  cp -R "${plugin_source_root}/${rel_path}" "${staged_runtime}/${rel_path}"
done
node "$runtime_root_helper" --preflight-install "$staged_runtime" >/dev/null

if [ "$agents_only" != "true" ]; then
  copy_skill "aivv" "aivv" "AIVV IV&V review orchestration skill" false \
    apply_patch shell_command spawn_agent
  copy_skill "aivv-fix" "aivv-fix" "AIVV finding investigation and remediation skill" false \
    apply_patch shell_command spawn_agent
  copy_skill "aivv-calibrate" "aivv-calibrate" "AIVV calibration corpus visualization skill (read-only)" false \
    shell_command
  copy_skill "aivv-view" "aivv-view" "AIVV read-only findings viewer skill" false \
    shell_command
  copy_skill "methodology" "aivv-methodology" "AIVV methodology support skill" true \
    shell_command
fi

write_agent_toml \
  "aivv-reviewer" \
  "AIVV general advisory reviewer for session work, artifacts, plans, and decisions. Read-only." \
  "${staged_runtime}/.aivv/prompts/reviewer-role.md" \
  "${staging_root}/agents/aivv-reviewer.toml"

write_agent_toml \
  "aivv-investigator" \
  "AIVV root-cause investigator for review findings. Read-only." \
  "${staged_runtime}/.aivv/prompts/investigator-role.md" \
  "${staging_root}/agents/aivv-investigator.toml"

if [ "${#backup_paths[@]}" -gt 0 ]; then
  backup_ts="$(date -u +%Y%m%dT%H%M%SZ)"
  backup_root="$(mktemp -d "${codex_root}/.aivv-install-backup.${backup_ts}-XXXXXX")"
  for rel_path in "${backup_paths[@]}"; do
    source="${codex_root}/${rel_path}"
    backup_destination="${backup_root}/previous/${rel_path}"
    mkdir -p "$(dirname "$backup_destination")"
    cp -R "$source" "$backup_destination"
  done
  {
    printf 'Original Codex root: %s\n' "$codex_root"
    cat <<'EOF'
Each entry under previous/ mirrors its original relative path under the Codex root.
To restore an entry, copy it back to that same relative path.
EOF
  } > "${backup_root}/README.txt"
  echo "Backed up existing AIVV destinations to $backup_root"
fi

if [ "$agents_only" = "true" ]; then
  mkdir -p "$agents_dest"
else
  mkdir -p "$skills_dest" "$agents_dest" "$runtime_dest"
fi

swap_in_progress="true"
for rel_path in "${replacement_paths[@]}"; do
  destination="${codex_root}/${rel_path}"
  if path_exists "$destination"; then
    if [ "$force" != "true" ]; then
      echo "Destination exists: $destination (rerun with --force to replace)" >&2
      exit 1
    fi
    replaced_paths+=("${rel_path}")
    rm -rf -- "$destination"
  else
    replaced_paths+=("${rel_path}")
  fi
  mv -- "${staging_root}/${rel_path}" "$destination"
done
swap_in_progress="false"

if [ "$agents_only" != "true" ]; then
  if [ "$force" = "true" ]; then
    remove_legacy_support_dir "${skills_dest}/.aivv" "methodology.md"
    remove_legacy_support_dir "${skills_dest}/skills" "aivv/SKILL.md"
    remove_legacy_support_dir "${skills_dest}/tools" "dispatch.mjs"
  fi

  if [ "$remove_legacy_methodology" = "true" ] && path_exists "${skills_dest}/methodology"; then
    rm -rf "${skills_dest}/methodology"
  fi
fi

if [ "$keep_backups_set" = "true" ]; then
  prune_verified_backups "$codex_root" "$keep_backups" "$backup_root"
fi

if [ "$agents_only" = "true" ]; then
  echo "Installed AIVV Codex subagents into $agents_dest"
  echo "Restart Codex to pick up new subagents."
else
  echo "Installed AIVV Codex skills into $skills_dest"
  echo "Installed AIVV Codex subagents into $agents_dest"
  echo "Installed AIVV Codex runtime support into ${runtime_dest}/{.aivv,skills,tools}"
  echo "Restart Codex to pick up new skills and subagents."
fi
