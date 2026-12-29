---
name: aivv
description: "Use for general AIVV advisory review of session work, documents, research, plans, designs, decisions, or code; optionally choose reviewers or lenses, target a project, or hand findings to /aivv-fix."
argument-hint: "[<file>|<idea>|N] [--reviewers=N] [--lens=<list>] [--plan <file>] [--fix] [--dry-run] [--target=<dir>] [--help]"
---

# AIVV Review

`/aivv` gives work to one or more separate reviewers and reports the problems they
find. It never changes the project. `/aivv-fix` fixes findings, and `/aivv-view`
opens a saved review.

For a plain review, follow [native-solo.md](references/native-solo.md) from its first
step to its last. It is the only page you need for:

```text
/aivv                         # what was done and decided in this session
/aivv src/module.ts           # a file
/aivv "Should we use Redis?"  # an idea
/aivv --plan docs/plan.md     # a plan that is not built yet
```

It also covers one `--lens`, `--target`, `--direction`, `--no-direction` and
`--thoroughness=fast`. `--dry-run` changes nothing in a review; it only keeps a fix
that follows from being applied.

## Other Requests

| Request or setting | Read |
|---|---|
| `--help` | Print [help-text.md](references/help-text.md) and stop. Answer a question about an option from it too. |
| `--setup` | [setup-wizard.md](references/setup-wizard.md). No review. |
| `--config-…` | [argument-parsing.md](references/argument-parsing.md#config-commands). No review. |
| `--maintenance` | [state-maintenance.md](../../.aivv/state-maintenance.md). No review. |
| `--eval` | [eval-harness.md](references/eval-harness.md), for maintainers of AIVV. No review. |
| Decisions copied from a report | Hand them to `/aivv-fix --resume <review-id>` or `/aivv-fix --resolve <review-id>`. |

A review with one of these needs `native-solo.md` and the page named here:

| Request or setting | Also read |
|---|---|
| More than one reviewer: a number such as `/aivv 3`, `--reviewers`, several lenses, `--lens-replicate`, `--full…`, `--thoroughness=thorough` or `exhaustive`, `default_reviewers` | [review-shape-resolution.md](references/review-shape-resolution.md), then [several reviewers](references/review-dispatch-lifecycle.md#case-b-n--2) |
| `--auto-lens`, `lens_detection_mode: smart` | [review-shape-resolution.md](references/review-shape-resolution.md#choose-lenses-automatically) |
| `--multi-model`, `multi_model_enabled: true` | [multi-model-dispatch.md](references/multi-model-dispatch.md) |
| `--ask-scope`, or a subject that is not clear | [scope-confirmation.md](references/scope-confirmation.md) |
| `--fix`, `auto_chain_fix: always` | [auto-chain-handoff.md](references/auto-chain-handoff.md) |
| `--runtime`, `--emit-runtime-probes`, `--ingest-runtime-results` | [review-log-schema.md](references/review-log-schema.md#runtime-evidence) |
| `--outer-cycle`, `--root-review-id`, `--predecessor-review-id`, or a review of what `/aivv-fix` just changed | [orchestration-workflow.md](references/orchestration-workflow.md) |
| Anything else, or options that contradict each other | [argument-parsing.md](references/argument-parsing.md) |

## Before Any of These

Every request except `--help` starts by finding the installed AIVV files once. Step 1
of `native-solo.md` does that. Where its block does not fit, such as in PowerShell, set
`SKILL_BASE_DIR` to the folder of this file and use the block under **Helper
resolution** in [runtime-root.md](../../.aivv/runtime-root.md#helper-resolution) with
the profile `aivv` (`--preflight aivv`). In a standalone installation that page is
`.aivv/runtime-root.md` in this folder. Reuse the result as `AIVV_ROOT`. If it fails,
show its `AIVV_INSTALLATION_INCOMPLETE` line once and stop. Do not try another
installation.

<!-- ANTIGRAVITY-SPECIFIC --> In Antigravity, also read
[antigravity.md](../../.aivv/platform-adapters/antigravity.md) for the tool names and for
the check that comes before you print a command for the user.

<!-- HERMES-AGENT-SPECIFIC --> In Hermes Agent, first load the host adapter with
`read_file` using the substituted absolute path
`${HERMES_SKILL_DIR}/../../.aivv/platform-adapters/hermes-agent.md`. Do not use
`skill_view` for this sibling path; it rejects parent traversal. If the template
token remains literal, stop with `AIVV_INSTALLATION_INCOMPLETE`.
