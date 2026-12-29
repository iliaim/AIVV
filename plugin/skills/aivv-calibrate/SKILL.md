---
name: aivv-calibrate
description: "Use for read-only analytics on a target project's AIVV calibration corpus."
argument-hint: "[--lens=<lens>] [--target=<dir>] [--raw]"
---

# AIVV Calibrate

Shows how AIVV has done in one project so far, from the calibration records that `/aivv` and
`/aivv-fix` save: how many findings each review had, how many were rejected, how often a
confirmed finding was right, and whether problems happened as often as the reviewers expected.
It changes nothing, starts no other agent and never compares projects.

Run this in the project, with the arguments that the user gave:

```bash
S="<folder of SKILL.md>"
S="$(cd -P "$S" && pwd)"
for A in "$S/.aivv" "$S/../../.aivv" "$S/../../aivv-runtime/.aivv"; do [ -f "$A/runtime-root.mjs" ] && break; done
AIVV_ROOT="$(node "$A/runtime-root.mjs" --preflight aivv-calibrate "$S")" || exit 3
node "$AIVV_ROOT/tools/aivv-calibrate.mjs" <arguments>
```

`<folder of SKILL.md>` is the folder of this file. The first lines find the other files of AIVV; for
PowerShell, see [runtime-root.md](../../.aivv/runtime-root.md#find-the-folder).

<!-- HERMES-AGENT-SPECIFIC --> In Hermes Agent, that folder is `${HERMES_SKILL_DIR}`. If you see
this text with the dollar sign and not a path, stop and say `AIVV_INSTALLATION_INCOMPLETE`.

| Argument | What it does |
|---|---|
| none | Reports on every lens |
| `--lens=<lens>` | Reports on one lens |
| `--target=<folder>` | Reports on another project |
| `--raw` | Prints the records themselves, as one JSON list |

Show the report as it is. If the command fails, show its message.

A rate appears only when there are enough records for it. A low number of rejected findings
does not prove that the others were right: most findings are never confirmed or refuted.
[The page on calibration records](../../.aivv/calibration/README.md), in
`.aivv/calibration/` of the folder `$AIVV_ROOT`, explains the numbers and has queries for other
questions.
