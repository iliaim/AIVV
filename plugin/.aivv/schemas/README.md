# Schemas

What the records of AIVV look like. [How They Are Checked](#how-they-are-checked) says which
ones a program compares with its schema.

| Schema | Describes | Written by | Used by |
|---|---|---|---|
| [`review-log.json`](review-log.json) | A review: `review-<id>.json` | `/aivv` | `/aivv-fix`, `/aivv-view` |
| [`finding.json`](finding.json) | One finding in the answer of a reviewer. [reviewer-answer.md](../prompts/reviewer-answer.md) shows the form. | The reviewer | `/aivv` |
| [`fix-log.json`](fix-log.json) | A fix: `fix-<id>.json` | `/aivv-fix` | `/aivv-fix`, `/aivv-view` |
| [`decisions.json`](decisions.json) | What the user decided on the findings of one review | `/aivv-fix --resolve` and `--resume`, from what the user copied in a report | the same, and `/aivv-view` |
| [`calibration.json`](calibration.json) | One line of `<lens>/<invocation-id>.jsonl`. [The page on calibration](../calibration/README.md) explains the kinds. | `/aivv`, `/aivv-fix` | `/aivv-calibrate` |
| [`config.schema.json`](config.schema.json) | [The settings](../configuration.md) | `/aivv --setup`, `--config-init`, `--config-set` | All skills |
| [`remediation-request.json`](remediation-request.json), [`remediation-claim.json`](remediation-claim.json) | What a user chose in the Action Inbox, and which run took it | `/aivv-view --inbox`, `/aivv-fix` | `/aivv-fix --action-request` |
| [`incident.json`](incident.json), [`problem.json`](problem.json), [`local-issue.json`](local-issue.json) | A failure of AIVV itself, a failure that comes back, and the issue about it | Nothing in AIVV writes a new one; [`/aivv-fix`](../../skills/aivv-fix/references/lifecycle-route.md) updates one that is there | `/aivv-view`, `/aivv-fix --incident`, `--problem`, `--issue` |
| [`lifecycle-evidence.json`](lifecycle-evidence.json), [`lifecycle-link.json`](lifecycle-link.json), [`closure-gate.json`](closure-gate.json) | Parts of those three | The same | The same |

The answer of an investigator is described in
[json-schema.md](../../skills/aivv-fix/references/json-schema.md), and the values for the kind
of a piece of evidence in [evidence-vocabulary.md](../evidence-vocabulary.md).

## How They Are Checked

`storage-paths.mjs publish-review` and `publish-fix-log` check a record against its schema before
they save it. A schema describes new and older records; its definition `new_log` lists what a
new one must have as well. Rules that compare fields or read other files are in
`tools/pre-write-validator.mjs`. `tools/stage-native-solo-review.mjs` checks the findings of a
reviewer, and `tools/incident-state.mjs` incidents, problems and issues.

No program compares the other files with their schema: decisions, calibration records, settings,
and the requests of the Action Inbox, which the Inbox itself writes and checks. Follow the schema
when you write one.

`tools/schema-check.mjs` is the checker for all of them. It differs from other JSON Schema
validators in two ways: text of only spaces counts as empty, and the `$comment` of a rule is
the message for a value that breaks it. It knows only the keywords that these schemas use; add
support there before you use another one. Other draft-07 validators can read the schemas too.

## Versions

`schema_version` counts for each kind of record on its own. It is 2 for reviews and fixes and
6 for settings. Do not compare them. A new setting does not raise the number; only a change
that breaks existing files does.

A record of a newer version is never changed or deleted. If it is the one that was asked for,
AIVV stops and says so. If not, AIVV leaves it out.
