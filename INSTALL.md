# Installing AIVV

## Host support

| Host | Review route and limits |
| --- | --- |
| [Claude Code](#claude-code) | Native plugin and bundled reviewer agents. |
| [Antigravity CLI](#antigravity-agy) | Native review dispatch verified on `agy` 1.5.22. The review was viewable; strict publication and a sandboxed fix handoff are separate checks. |
| [Codex](#codex-plugin) | Native plugin plus separately installed reviewer profiles. The parent session determines effective reviewer permissions; the extra hook is unverified. |
| [Hermes Agent](plugin/.aivv/platform-adapters/hermes-agent.md) | Experimental skill discovery only, not operational review or remediation. |

## Claude Code

In a Claude Code session, run:

```text
/plugin marketplace add iliaim/AIVV
/plugin install aivv@aivv
```

The equivalent terminal commands are:

```bash
claude plugin marketplace add iliaim/AIVV
claude plugin install aivv@aivv
```

Restart Claude Code, confirm AIVV appears in `/plugin`, and run `/aivv` in a repository you want reviewed.

To update, run `/plugin update aivv`. To remove AIVV, run `/plugin uninstall aivv`.

## Antigravity (AGY)

Install the portable AIVV plugin directly into Antigravity using the `agy` CLI:

```bash
git clone --branch main https://github.com/iliaim/AIVV.git AIVV
agy plugin validate ./AIVV/plugin --json
agy plugin install ./AIVV/plugin
agy plugin enable aivv
agy plugin list
```

Start a new Antigravity session (or reload plugins) and run `/aivv` in the repository you want reviewed. Use the CLI adapter's [evidence and limits](plugin/.aivv/platform-adapters/antigravity.md) before relying on a chained fix.

### Notes and maintenance

- **Validator vs. installed behavior:** On `agy` 1.5.22 the shared package validator detected five skills but exited nonzero: it skipped two Claude-specific agent definitions and warned about the Claude hook layout. The enabled plugin still ran a native review with two built-in `research` subagents. Do not treat a nonzero validator result as a clean pass; investigate any additional diagnostics.
- **Storage:** The macOS terminal sandbox can deny access to AIVV's external store under `~/Library/Application Support/AIVV`. A denied workflow must stop and say which operation failed; a successful review does not prove a fresh sandboxed `/aivv-fix` can access that store.
- **Skill visibility:** Antigravity loads all `skills/*/SKILL.md` directories in the plugin, so the support-only `methodology` skill also appears alongside `/aivv`, `/aivv-fix`, `/aivv-view`, and `/aivv-calibrate`.
- **Requirements:** `git` and `node` on `PATH`; `/aivv-view` also requires Bash and `jq` 1.6+. See the [Antigravity adapter](plugin/.aivv/platform-adapters/antigravity.md) for tool mappings and lifecycle details.
- **Update:** pull the latest AIVV checkout and reinstall:

  ```bash
  git -C /path/to/AIVV pull --ff-only origin main
  agy plugin uninstall aivv
  agy plugin install /path/to/AIVV/plugin
  agy plugin enable aivv
  ```

- **Uninstall:** run `agy plugin uninstall aivv`.

## Codex plugin

From Codex CLI, add the AIVV marketplace and install the plugin:

```bash
codex plugin marketplace add iliaim/AIVV --ref main
codex plugin add aivv@aivv
```

Start a new Codex chat and ask: `Review the changes in this repository with AIVV.`

The native plugin packages AIVV's skills and support files. AIVV's custom reviewer and investigator `.toml` profiles still require the installer below with `--agents-only` (PowerShell `-AgentsOnly`) so skills and `aivv-runtime` are not duplicated. Do **not** run the full standalone installer alongside the native Codex plugin. The [adapter notes](plugin/.aivv/platform-adapters/codex.md) record the verified coverage and limits.

```bash
./scripts/install-codex.sh --scope user --agents-only
```

```powershell
.\scripts\install-codex.ps1 -Scope user -AgentsOnly
```

The native plugin and agent-profile installer have separate update paths. When updating, rerun the `--agents-only` (`-AgentsOnly`) command from the matching AIVV checkout with `--force` (`-Force`).

Codex skips bundled plugin hooks until the user trusts the exact definition. AIVV's extra command allowlist has not been verified on Codex; don't rely on it as a sandbox. Review agents inherit the parent session's effective permissions. Use a read-only parent session when the review needs enforced read-only access.

## Standalone Codex install and agent profiles

Clone the repository, make sure `node` is on `PATH`, and run the installer for your shell. It installs standalone skills, the shared `aivv-runtime`, and reviewer and investigator profiles in the selected Codex root. Do **not** use the full standalone install together with the [native Codex plugin](#codex-plugin), or skills and runtime files will be duplicated; native plugin users should pass `--agents-only` (`-AgentsOnly`) instead.

```bash
./scripts/install-codex.sh --scope user
```

```powershell
.\scripts\install-codex.ps1 -Scope user
```

Restart Codex after installation. See [the adapter notes](plugin/.aivv/platform-adapters/codex.md) for the current capability boundary.

The installer checks the source and stages a complete replacement before backing up or replacing installed files. The staged runtime must pass all four AIVV preflight profiles using its own files. If the installer finds an existing destination, it stops and lists the conflicts unless you use the force option.

To upgrade or repair a standalone `aivv-runtime` reported as incomplete, rerun the installer from a complete, current AIVV checkout with the same scope and Codex root as the existing installation. Add `--force` (PowerShell `-Force`) and restart Codex after it succeeds. The installer backs up existing AIVV destinations under the selected Codex root and prints the backup path. The `previous/` directory preserves each original path for recovering local edits.

Optional flags:

- `--agents-only` (PowerShell `-AgentsOnly`): install or replace only `agents/aivv-reviewer.toml` and `agents/aivv-investigator.toml`, leaving `skills/`, `aivv-runtime/`, and legacy support directories untouched. Cannot be combined with `--remove-legacy-methodology` (`-RemoveLegacyMethodology`).
- `--keep-backups <N>` (PowerShell `-KeepBackups <N>`): after replacement succeeds, prune older verified AIVV backup directories under the selected Codex root so only the `N` newest remain (`N` must be a positive integer `>= 1`). Only directories matching `.aivv-install-backup.*` or `.aivv-install-backup-*` that contain both `README.txt` and `previous/` are considered; unverified or unrelated entries are never removed.

## Hermes Agent (experimental local skills-only route)

Hermes does not need an AIVV Python plugin or copied skill files. Point one Hermes profile's `skills.external_dirs` at the `plugin/skills` directory in an AIVV checkout. This exposes the existing canonical skills; it does **not** establish that AIVV review dispatch, reviewer isolation, read-only enforcement, persistence, peer-skill chaining, or remediation works in Hermes.

### Install

1. Clone the canonical AIVV source from the public `main` branch, or use an existing checkout:

   ```bash
   git clone --branch main https://github.com/iliaim/AIVV.git AIVV
   ```

   Hermes external skill directories are local filesystem paths, not GitHub URLs. For updates to a clean clone, run `git -C /path/to/AIVV pull --ff-only origin main` after checking for local changes. Note the absolute path to the checkout's `plugin/skills` directory.
2. Choose the Hermes profile explicitly and inspect its current external directories:

   ```bash
   hermes profile list
   hermes -p default config path
   hermes -p default config get skills.external_dirs
   ```

3. Ensure template substitution is enabled, then add the AIVV skills root. Replace the example path with the real absolute path:

   ```bash
   hermes -p default config set skills.template_vars true
   hermes -p default config set skills.external_dirs '["/absolute/path/to/AIVV/plugin/skills"]'
   ```

   `skills.external_dirs` replaces the full list. If the profile already has entries, include those existing paths plus the AIVV path in the new JSON list; do not accidentally remove other skill sources. Use `hermes -p <profile>` consistently for a non-default profile.

4. From the local terminal, verify Node and all operational route preflights. Set `AIVV_PLUGIN` to the checkout's `plugin` directory:

   ```bash
   AIVV_PLUGIN="/absolute/path/to/AIVV/plugin"
   for skill in aivv aivv-fix aivv-view aivv-calibrate; do
     node "$AIVV_PLUGIN/.aivv/runtime-root.mjs" --preflight "$skill" "$AIVV_PLUGIN/skills/$skill" || exit 1
   done
   ```

5. Verify the profile-specific discovery list, then start a new Hermes session or run `/reload-skills` in an existing session. The CLI should show the five AIVV entries as external and enabled:

   ```bash
   hermes -p default skills list --source local --enabled-only
   ```

   In-session, use Hermes `skills_list` and `skill_view` to confirm the names `aivv`, `aivv-fix`, `aivv-view`, `aivv-calibrate`, and `methodology` and check their loaded source.

### Limits and maintenance

- **Local terminal backend only for now.** Hermes and its terminal backend must access the same AIVV path and have Node.js on `PATH`. Docker, SSH, and other remote terminal backends are unsupported until path and Node access are verified from inside that backend.
- `/aivv-view` additionally requires Bash and `jq` 1.6 or later. Other commands may have their own existing AIVV runtime requirements.
- Hermes ignores Claude Code's `user-invocable: false` frontmatter, so the support-only `methodology` skill also appears as `/methodology` in Hermes. This is a known visibility difference.
- Hermes resolves same-named skills in this order: project, profile-local, `skills.create_dir` (if configured), then external directories. A higher-priority skill can shadow AIVV; verify the loaded skill source when results are unexpected.
- The external directory is the live AIVV checkout, not a copy or pinned snapshot. Its contents are writable if Hermes tools and OS permissions allow it. `skills.write_approval` only gates skill-manager writes, applies to the whole profile, and is **not** a filesystem sandbox. Use an OS-enforced read-only source if you need write protection.
- If the old AIVV Hermes plugin is already installed and its command surface overlaps, first verify the external skills, then disable the old plugin in that same profile with `hermes -p <profile> plugins disable aivv`. Disabling is reversible; do not remove its files or stored data as part of this setup.
- To update, update the AIVV checkout and reload/restart the Hermes session. To uninstall, remove only the AIVV path from that profile's `skills.external_dirs` list while preserving the other entries.

## Data and permissions

AIVV stores review, fix, and calibration state in a per-user location outside the project checkout. The exact paths, migration behavior, and privacy boundaries are documented in the [runtime contract](plugin/.aivv/runtime-contract.md). Review output can contain excerpts from the target project; handle and share it accordingly.

The runtime requires Node.js on `PATH`. AIVV does not require an npm package or an MCP server.
