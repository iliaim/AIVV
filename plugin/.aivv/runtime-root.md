# Where AIVV's Own Files Are

AIVV is installed in one folder, which its pages call `AIVV_ROOT`. It holds `.aivv/`, `skills/` and
`tools/`. Every page, program and schema of AIVV comes from there, and never from the project under
review, even if that has a file of the same name.

## Find the Folder

Do this once, before you read saved records or start another agent. `<folder of SKILL.md>` is the
folder of the `SKILL.md` that you loaded. `<profile>` is the name of that skill: `aivv`, `aivv-fix`,
`aivv-view` or `aivv-calibrate`.

```bash
S="<folder of SKILL.md>"
S="$(cd -P "$S" && pwd)"
for A in "$S/.aivv" "$S/../../.aivv" "$S/../../aivv-runtime/.aivv"; do [ -f "$A/runtime-root.mjs" ] && break; done
AIVV_ROOT="$(node "$A/runtime-root.mjs" --preflight <profile> "$S")" || exit 3
echo "$AIVV_ROOT"
```

In PowerShell:

```powershell
$S = "<folder of SKILL.md>"
$A = ".aivv", "../../.aivv", "../../aivv-runtime/.aivv" | ForEach-Object { Join-Path $S "$_/runtime-root.mjs" } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
$AIVV_ROOT = node "$A" --preflight <profile> $S
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$AIVV_ROOT
```

- A later command may run in a new shell. Give it the printed path; do not look for it again.
- From now on read AIVV's pages there: `$AIVV_ROOT/.aivv/…` and `$AIVV_ROOT/skills/<skill>/references/…`.
  A link in a page is relative to that page.
- If the commands fail, show their message once and stop. A part of the installation is missing. The
  user has to install AIVV again and restart the program. Do not take the missing file from another
  copy or version.

## Which Folder It Is

`runtime-root.mjs` takes the first of these:

1. `AIVV_ROOT`, if that is set in the environment. This is for trying another copy, so it counts even
   if files are missing there.
2. `CLAUDE_PLUGIN_ROOT`, then `PLUGIN_ROOT`, if AIVV is in that folder. Other plugins use these names
   too.
3. The installation that the skill belongs to. Links are followed first, so that a skill in a linked
   folder finds the right one. The installer for Codex gives each skill a small `.aivv` folder with
   this page and `runtime-root.mjs`; the rest is in `aivv-runtime`, beside the `skills` folder.
4. `$CODEX_HOME/aivv-runtime`.
5. The installation that `runtime-root.mjs` is in.

Then it checks that every file is there that the skill needs, and names those that are missing.
