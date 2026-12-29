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

First find the installed AIVV files once. Set `SKILL_BASE_DIR` to the folder of this
file and run the block under **Helper resolution** in
[runtime-root.md](../../.aivv/runtime-root.md#helper-resolution) with the profile
`aivv-calibrate`. In a standalone installation that page is `.aivv/runtime-root.md` in this
folder. Use the path that it prints as `AIVV_ROOT` below. If it fails, show its
`AIVV_INSTALLATION_INCOMPLETE` line once and stop. Do not try another installation.

<!-- ANTIGRAVITY-SPECIFIC --> In Antigravity, load
[antigravity.md](../../.aivv/platform-adapters/antigravity.md) for `run_command`
and `AIVV_ROOT` pinning details.

<!-- HERMES-AGENT-SPECIFIC --> In Hermes Agent, load the host adapter with
`read_file` from `${HERMES_SKILL_DIR}/../../.aivv/platform-adapters/hermes-agent.md`
before using host-specific operations. Do not open that sibling path with
`skill_view` because Hermes rejects parent traversal. If the template token is
unexpanded, stop with `AIVV_INSTALLATION_INCOMPLETE`.

Run this in the project, with the arguments that the user gave:

```bash
node "$AIVV_ROOT/tools/aivv-calibrate.mjs" <arguments>
```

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
`$AIVV_ROOT/.aivv/calibration/`, explains the numbers and has queries for other questions.
