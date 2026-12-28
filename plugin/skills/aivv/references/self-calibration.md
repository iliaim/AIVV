# Self-Calibration (Step 7)

Append-only JSONL calibration write contract for `/aivv`.

## Path And Routing

Write to `<calibration_dir>/<lens>/<invocation-id>.jsonl`: one file per lens for this
invocation, named by the `<id>` of its `review-<id>.json`. No other run writes these files.

Use the cached external `<calibration_dir>` from `.aivv/target-resolution.md`.
Do not infer storage from reviewed paths. The `<lens>` directory segment is the lens file's `calibration_lens`
frontmatter value, defaulting to the lens name. Never hardcode `code`.

Multi-lens routing:
- Homogeneous: write to the single lens's shard.
- `review_meta`: write one record into each contributing lens's file, all with the same
  `review_id`. `findings_produced` counts the findings recorded under that lens.
- A finding belongs to its `lens`, or to the first one when it lists several. Outcome
  records (false or true positive, `bad_fix`, `false_negative`) go to that lens's file.

## Append Procedure

For every calibration write:

1. Build a valid single-line JSON object.
2. Escape quotes, backslashes, and newlines per JSON.
3. Use the shared storage `read --area calibration` command with cached context
   to read this invocation's own shard `<calibration_dir>/<lens>/<invocation-id>.jsonl`
   if present; otherwise treat as empty.
4. Append record plus `\n`.
5. Stage the complete updated shard in private scratch and publish via the shared
   storage mutation helper, creating the external lens directory there if absent.

<!-- CLAUDE-CODE-SPECIFIC -->
Claude Code/Codex may use native writes for the scratch candidate; active
calibration publication uses the shared storage mutation helper on both hosts.

Publish a complete staged shard without `--append`, or a file containing only
new JSONL lines with `--append`:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$storage_context_file" \
  --area calibration --relative "$lens/$invocation_id.jsonl" --source "$record" --append
```

## Outcome Cases

- User rejects finding: `kind=false_positive`.
- User rejects agreed N-reviewer finding: `dual_false_positive` or
  `n_way_false_positive`.
- User rejects unique N-reviewer finding: `false_positive`.
- Finding later confirmed real: `true_positive`, `dual_true_positive`, or
  `n_way_true_positive_agreement`.
- Review missed later-shipped bug: `false_negative` with `bug` and `category`.
- User accepts all findings: no outcome record.

Records with severity must uppercase to `CRITICAL`, `MAJOR`, `MINOR`, or
`POLISH`. See `.aivv/calibration/README.md` for full schema semantics.

## Always-Fires `review_meta`

Append one `review_meta` record for every successful non-voided `/aivv`
invocation, even clean reviews. aivv-fix:review_meta

Required fields:

- `lens`
- `kind: "review_meta"`
- `findings_produced`: integer >=0; count of the canonical findings Step 7.5 will
  write for this lens. For `cold_multi_review` and `cold_multi_model`, use post-dedup
  synthesized finding count, not raw per-reviewer/provider totals. For
  `cold_single_review` and `same_agent_review`, use parsed sidecar count.
- `reviewers`: actual reviewer count.
- `review_id`: invocation id used in `review-<id>.json`.
- `ts`: current UTC RFC3339 timestamp with `Z`.

`review_id` is the denominator de-dup key. `/aivv-fix` skips its own
`review_meta` when consuming `/aivv --review-id=<id>` because `/aivv` already
wrote the denominator.

If Step 6 voided the review with `WORKSPACE_DRIFT_VOIDED_REVIEW`, do not write
`review_meta` or review log state.

Do not prompt the user about calibration. FP/TP/FN writes need clear signals;
`review_meta` still records the denominator when no outcome signal exists.

Optional `/lesson` logging for FP/FN signals is best-effort only and silently
skipped when unavailable.
