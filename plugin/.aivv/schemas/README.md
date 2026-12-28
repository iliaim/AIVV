# AIVV Schemas

Machine-parseable contracts for AIVV artifacts. Schemas are versioned via the plugin version; a schema change is a plugin-version change.

The evidence `kind` values used across findings, fixes, and lifecycle records are defined in [`evidence-vocabulary.md`](../evidence-vocabulary.md).

## Shipped schemas

| Schema | Purpose | Emitted by | Consumed by |
|---|---|---|---|
| [`finding.json`](finding.json) | Envelope for a single IV&V finding | `aivv:reviewer` (JSONL sidecar after prose review; format in [`reviewer-role.md`](../prompts/reviewer-role.md)) | `/aivv-fix` Step 1 COLLECT, wont-fix registry fingerprinting, multi-reviewer consensus dedup |
| [`review-log.json`](review-log.json) | Session record for a completed `/aivv` run (reviewers, lens, finding refs, status) | `/aivv` orchestrator | `/aivv-fix` Step 1 COLLECT, session index queries |
| [`fix-log.json`](fix-log.json) | Session record for a completed `/aivv-fix` run (findings addressed, dispositions, wont-fix entries) | `/aivv-fix` orchestrator | Session index queries, audit trail |
| [`decisions.json`](decisions.json) | User decisions on the findings of one saved review | The user, by copying them from a static `/aivv-view` report | `/aivv-fix --resume` and `--resolve` |
| [`index.json`](index.json) | Manifest of all AIVV session logs under `.aivv/state/` | `/aivv` + `/aivv-fix` orchestrators | Session lookup, cross-session dedup |
| [`calibration.json`](calibration.json) | Envelope for a single calibration record (one JSONL line in a `.aivv/calibration/<lens>/<invocation-id>.jsonl` shard, or a legacy `<lens>.jsonl`) | `/aivv` Step 7 + `/aivv-fix` Step 7 | `/aivv-calibrate`, read-side analytics |
| [`config.schema.json`](config.schema.json) | Golden additive user-preferences schema; current authoring target for config defaults and valid keys | `/aivv --config-init`, `/aivv --config-set`, `/aivv --setup`, first-run auto-create | `/aivv` Step 1.5 preference resolution |
| [`incident.json`](incident.json) | Incident lifecycle record for observed AIVV failures | `tools/incident-state.mjs` (Slice 1A writer) | `aivv-view`, lifecycle helper validation |
| [`problem.json`](problem.json) | Problem-cluster lifecycle record for recurring/systemic AIVV failure classes | Problem/local lifecycle helpers | aivv-view, local issue mirrors, future `/aivv-fix` lifecycle routing |
| [`local-issue.json`](local-issue.json) | Local GitHub-style issue mirror for lifecycle follow-up actions | Problem/local lifecycle helpers | aivv-view, future GitHub sync |
| [`lifecycle-evidence.json`](lifecycle-evidence.json) | Shared evidence object for lifecycle records | Incident/problem/local issue writers | Closure gates, RCA evidence refs, viewer lifecycle projection |
| [`lifecycle-link.json`](lifecycle-link.json) | Shared relationship link object for lifecycle records | Incident/problem/local issue writers | Viewer lifecycle projection, future issue sync |
| [`closure-gate.json`](closure-gate.json) | Shared closure gate object for lifecycle records | Incident/problem/local issue writers | Closure validation and viewer lifecycle projection |
| [`state-compat-index.json`](state-compat-index.json) | Derived-index-only compatibility artifact for deterministic historical review/fix-log backfill proposals; original logs remain read-only | `tools/state-compat-index.mjs` | Future maintenance/viewer readers that need explicit historical compatibility data |
| [`remediation-request.json`](remediation-request.json) | Immutable, user-selected local Action Inbox remediation request | `tools/aivv-action-inbox.mjs serve` | `/aivv-fix --action-request=<uuid>` claim-and-revalidate route |
| [`remediation-claim.json`](remediation-claim.json) | Exclusive claim for one Action Inbox remediation request | `tools/aivv-action-inbox.mjs claim` | `/aivv-fix --action-request=<uuid>` audit trail |

[`.aivv/calibration/README.md`](../calibration/README.md) remains the prose-source-of-truth for human readers (when-to-record guidance, interpretation notes, jq queries); `calibration.json` is the machine-readable contract — `oneOf` discriminator over `kind` enforces kind-specific required fields with suffix-tolerant convergence-kind matching.

## Relationship to the full investigator schema

`finding.json` is the **envelope** — minimum fields for an orchestrator to triage, dedup, and hand off a finding. It omits the deep root-cause analysis, codebase scan, fix proposal, and prevention-mechanism fields.

The **full finding schema** (used by `aivv:investigator` for root-cause reports) lives at [`../../skills/aivv-fix/references/json-schema.md`](../../skills/aivv-fix/references/json-schema.md). A full finding is a superset — it MUST include all envelope fields plus the investigator-specific extensions.

Envelope-only ships first because:
- It covers the two highest-value machine-reads: `/aivv-fix` Step 1 COLLECT and multi-reviewer consensus dedup.
- It doesn't force the reviewer into template-filling mode — prose reasoning stays primary.
- It's forward-compatible with the full investigator schema.

## Validation

`storage-paths.mjs publish-review` and `publish-fix-log` check a log against its schema before they save it. The schema describes new and older logs; its definition `new_log` lists what a new log must have as well. The rules that compare fields or read other files are in `tools/pre-write-validator.mjs`. `tools/incident-state.mjs` checks incident, problem and local-issue records against their schemas.

`tools/schema-check.mjs` is the checker for all of them. It differs from other JSON Schema validators in two ways: text of only spaces counts as empty, and the `$comment` of a rule is the message for a value that breaks it. It knows only the keywords that these schemas use; add support there before you use another one.

To check one finding by hand, use any draft-07 validator, for example `ajv validate -s .aivv/schemas/finding.json -d finding.json`. `ajv-cli` is not a dependency.

## Config Schema

`config.schema.json` is the golden additive config schema. It is the current source of truth for defaults, valid key names, and user-facing config writes. New config keys are added to this schema; there are no per-version config schema files.

`schema_version` remains accepted as compatibility/minimum-reader metadata. The current writer stamps `schema_version: 6`; additive key additions do not bump that value. Bump it only for a genuine breaking config-format change.

## Version Domains

`schema_version` is local to the artifact family. Config files use the golden config domain and currently stamp `6`; runtime review/fix/outer-loop state logs use the state-log domain and currently stamp `2`; lifecycle records use their own schema domain. Do not compare these numbers across families and do not stamp review/fix logs with the config schema version.

The per-invocation state preamble is route-sensitive: unrelated historical state files with a newer state schema warn and remain in place, while selected state such as `--review-id=<id>` still fails closed if it is newer or corrupt. Historical audit logs are not rewritten, deleted, or quarantined automatically.
