# AIVV Calibration

Append-only JSON Lines data accumulates in the resolved external per-user
calibration store. This shipped directory documents the format; it is not a
consumer runtime destination. Resolve and save the invocation context using
`../target-resolution.md`; `<calibration_dir>` and `<state_dir>` below refer to
that context. Legacy project corpora remain read-only/importable history.

## Layout

Each `/aivv` or `/aivv-fix` run writes its own JSONL file per lens, so two runs
never write the same file:

```
<calibration_dir>/
  general/<invocation-id>.jsonl   # one run's records for one lens
  code/… , sec/… , ux/… …         # one directory per lens
  code.jsonl                      # shared file from an older version: read, never written
  eval-runs/                      # reserved; not a lens
```

`<invocation-id>` is the `<id>` of that run's `<state_dir>/review-<id>.json` or
`fix-<id>.json`. `/aivv-calibrate` reads a lens's shared file and its directory together.

**Writes use the shared helper.** Stage a validated JSONL record in private scratch,
then run `node "$AIVV_ROOT/tools/storage-paths.mjs" write --context
"$storage_context_file" --area calibration --relative "$lens/$invocation_id.jsonl"
--source "$record" --append`. Or publish a complete staged shard without
`--append`. Direct host writes to active calibration would race explicit import.
See the review/fix Step 7 references for record construction and dedup rules.

## Record schema

Each line is a single JSON object. Current fields:

| Field | Values | Meaning |
|---|---|---|
| `ts` | RFC 3339 UTC timestamp with `Z` | When the record was written |
| `lens` | a value from the `lens` enum in `.aivv/schemas/calibration.json` (e.g. `general`, `code`, `sec`, `visual`) | Lens the finding/bug belongs to |
| `kind` | `false_positive`, `dual_false_positive`, `n_way_false_positive`, `true_positive`, `dual_true_positive`, `n_way_true_positive_agreement`, `false_negative`, `bad_fix`, `auto_deferred_at_cap`, `review_meta`, `fix_introduced_bug`, `challenger_caught_issue`, `challenger_false_positive`, `recurring_class_missed`, `challenge_budget_exhausted`, `pre_write_validator_caught` | Calibration category |
| `finding` | string | Summary (present on `*false_positive` and `*true_positive*` kinds) |
| `severity` | `CRITICAL`/`MAJOR`/`MINOR`/`POLISH` | Severity as flagged by the reviewer (present on FP and TP kinds). POLISH is the orthogonal value-add tier per `.aivv/methodology.md` and `.aivv/schemas/finding.json`. |
| `impact_tier` | `CATASTROPHIC`/`SEVERE`/`MODERATE`/`NEGLIGIBLE` (optional) | legacy-schema compatibility rules DEFECT-track impact tier when the calibrated finding used `severity_model: impact_likelihood`. Store with `likelihood` to preserve the reviewer’s cell-map reasoning. |
| `likelihood` | `CERTAIN`/`PROBABLE`/`POSSIBLE`/`UNLIKELY` (optional) | legacy-schema compatibility rules DEFECT-track likelihood when the calibrated finding used `severity_model: impact_likelihood`. Store with `impact_tier` so rare high-impact findings remain distinguishable from common high-impact findings. |
| `manifestation` | `observed`/`not_observed`/`unknown` (optional) | Impact-likelihood outcome evidence. `observed` means the defect or harm mode manifested in runtime, tests, user report, incident evidence, or a reproduced failure. `not_observed` means the finding was confirmed real but no manifestation was observed in the available evidence window. `unknown` preserves that no manifestation evidence is available and is excluded from likelihood-calibration percentages. FP/TP adjudication is reviewer-correctness evidence, not a substitute for this field. |
| `value` | `high`/`medium`/`low` (optional) | legacy-schema compatibility rules IMPROVEMENT-track value rating for POLISH findings. |
| `effort` | `trivial`/`moderate`/`invasive` (optional) | legacy-schema compatibility rules IMPROVEMENT-track effort rating for POLISH findings. `value: high` + `effort: trivial` is the Quick-Win shape. |
| `rule_id` | string (optional) | Stable rule identifier from `.aivv/standards/<file>.md` (e.g., `A11Y-2.4.11`, `HEU-NN6`, `MC-008`, `VD-059`). When the reviewer flagged a specific rule by ID, calibration entries SHOULD include this field on FP/TP/FN records (not on `review_meta`). Older entries without `rule_id` remain valid (backward compat). Enables per-rule FP/TP rate aggregation via `jq` (see "jq aggregators" below). |
| `reason` or `evidence` | string | Why the finding was dismissed (FP) or why it was a real defect (TP) |
| `bug` | string | Bug description (present on `false_negative` kinds) |
| `category` | `correctness`/`security`/`edge-case` | Bug category (present on `false_negative`) |
| `fix_regression` | string | What broke after the fix was applied (present on `bad_fix` kind) |
| `findings_produced` | integer ≥0 | `findings_produced` is integer >=0; count of the in-memory canonical findings array Step 7.5 will write to the review log. For `cold_multi_review` and `cold_multi_model`, use the post-dedup synthesized finding count from Step 6, not the sum of per-reviewer or per-provider raw findings; for `cold_single_review` and `same_agent_review`, use parsed JSONL sidecar count. Zero-finding clean reviews emit 0. |
| `reviewers` | integer ≥1 | Number of reviewers in the session (mirrors `review_log.reviewers`; present on `review_meta` kind). |
| `review_id` | string | Invocation ID linking the record back to `<state_dir>/review-<id>.json` (or `fix-<id>.json` when `/aivv-fix` writes the record per the de-dup contract). Unique key for the `review_meta` corpus. |
| `root_cause_of_bad_fix` | string | Why the fix went wrong. Free-form string. **Example values observed so far** (guidance, not a closed enum): `prerequisite-not-met` (environmental precondition not verified before fix — single empirical instance, see `.aivv/methodology.md` Phase 1.5 canonical example), `other` (catch-all). Pick the most accurate label for what actually happened — do NOT round to the example values above unless they fit. Promote to formal JSON Schema enum at N≥3 distinct empirical values per Operating Principle 1. |

`lens` is the standard top-level field (see line 14) and applies to all kinds, including `bad_fix` — not re-listed in the kind-specific rows above for consistency.

**Severity write rule.** When writing a calibration record with a `severity`, it MUST be one of the canonical uppercase enum values (`CRITICAL`/`MAJOR`/`MINOR`/`POLISH`); lowercase/abbreviated forms are drift. The orchestrator normalizes to uppercase on write (`critical`→`CRITICAL`). `severity` is OPTIONAL — records without it (e.g., `review_meta` and other non-finding kinds) are valid and unaffected by this rule. Historical corpora may still carry lowercase forms from before normalization; treat them as their uppercase equivalents and do not rewrite them.

**Convergence-kind suffixes (operator extension).** Operators may extend the canonical convergence kinds with a trailing `_<context>` suffix to capture inline what the reviewers converged on (e.g., `dual_true_positive_on_orchestrator_defaults`). The trailing context is opaque to the schema — readers MUST treat any kind whose prefix is `dual_true_positive` or `n_way_true_positive_agreement` as the canonical convergence kind. The bare canonical forms (`dual_true_positive`, `n_way_true_positive_agreement`) are also valid and recommended when no extra context is needed.

**When to record `true_positive`:** When a reviewer flags a finding that is later confirmed to be a real defect — by user agreement, by the fix landing in `/aivv-fix`, or by post-ship empirical evidence. Distinct from `false_positive` (reviewer mistake) and `false_negative` (real bug the reviewers missed — recorded post-ship). The `true_positive` record is the precision-side complement of `false_positive`: it gives the FP-rate one-liner a meaningful denominator (FP + TP = "agreed reviewer events") and lets a parallel TP-rate one-liner compute precision directly.

**When to record `dual_true_positive` / `n_way_true_positive_agreement`:** Orchestrator-emitted when N≥2 (resp. N≥3) reviewers independently flag the same finding and it is later confirmed real. Parallel to `dual_false_positive` / `n_way_false_positive` on the FP side. The epistemic signal is "consensus among independent reviewers was correct" — distinct from a single-reviewer `true_positive`, which carries weaker evidence.

**When to record `bad_fix`:** When a fix proposed and executed by `/aivv-fix` is later found to have introduced a regression (broken behavior, wrong assumption, missed precondition). Distinct from `false_positive` (fix wasn't needed) and `false_negative` (fix didn't catch a real bug — that's recorded as a missed finding, not a bad fix).

**When to record `review_meta`:** Per-review-session metadata; one record per `/aivv` invocation regardless of finding count (zero-finding clean reviews still write a record). Numerator-denominator math for true precision uses these as the denominator — `findings_produced` is the count of findings the reviewer(s) emitted, which lets `/aivv-calibrate` compute "of N findings produced, how many were FP / TP / not yet classified." Existing readers that count `kind`-by-frequency MUST exclude `review_meta` to avoid pollution (it is metadata, not a calibration event).

**One count per review.** `/aivv` writes one `review_meta` for each lens that took part, all with the review's `review_id`. `findings_produced` counts the findings recorded under that lens (a finding several lenses share counts under its first), so the lenses add up to the review's total. Older multi-lens records repeat the total in every lens. `/aivv-fix` writes a `review_meta` only when its findings did not come from a saved `/aivv` review, because that review already wrote one. `/aivv-calibrate` counts each `review_id` once per lens.

The JSON Schema for these records is [`../schemas/calibration.json`](../schemas/calibration.json).

## What `/aivv-calibrate` reports

- **Rejected findings**: false-positive records out of all `findings_produced`. Rejections are recorded as they happen, so this is the number to watch.
- **FP and TP rate**: the split among findings with a recorded verdict. Confirmations are recorded only on purpose, so the rates appear once at least one exists and five findings have a verdict.
- **Findings per review**: from `review_meta`.
- **Likelihood calibration**: how often a finding of each likelihood tier turned out to have manifested, from records whose `manifestation` is `observed` or `not_observed`. A false or true positive says whether the reviewer was right, not whether the harm occurred. A tier needs 10 such records. The report flags `CERTAIN` below 70%, `PROBABLE` below 50%, `POSSIBLE` outside 20% to 80%, and `UNLIKELY` above 40%.

These records are few and come from people who chose to react. Treat the numbers as hints; never raise or lower a severity because of them automatically.

## Reading the records with jq

```bash
cd "$calibration_dir"
records() { cat "./$1.jsonl" "./$1"/*.jsonl 2>/dev/null; }

records general | jq -s '.'                                            # everything
records general | tail -n 20 | jq '.'                                  # the last 20
records general | jq -c --arg since 2026-01-01 'select(.ts >= $since)' # since a date (UTC)
```

Rejected findings per rule, for records with a `rule_id`, worst first. Add
`and .severity == "POLISH"` after the `test(…)` to look at one tier:

```bash
records general | jq -s '
  map(select(.kind | test("^(dual_|n_way_)?(false|true)_positive($|_)")))
  | group_by(.rule_id // "none")
  | map({rule_id: (.[0].rule_id // "none"), judged: length, rejected: (map(select(.kind | test("false_positive"))) | length)})
  | sort_by(-.rejected / .judged)'
```

Consider retiring a rule when more than 30% of at least 10 judged findings were
rejected and some of them were confirmed. A rule with rejections alone has no
recorded confirmations, not necessarily no correct findings.

## Multi-lens evaluation protocol

Use this manual protocol when you want to evaluate whether multi-lens dispatch (`--lens=a,b`) produces findings that homogeneous same-lens dispatch (`--lens=a`) does not. Its central question — *does methodological diversity at dispatch time produce real epistemic gain, or is it prompt ornamentation?* — needs several evaluations to answer, not one.

### Step 1 — Run the A/B pair

Pick a diff worth reviewing (real session work, not synthetic). Run `/aivv` twice over the SAME diff with different lens configurations:

```
# Baseline (homogeneous, single lens)
/aivv 2 --lens=code

# Treatment (multi-lens, same N reviewers)
/aivv 2 --lens=code,sec
```

Both invocations write `review-<id>.json` files to `<state_dir>/`. Note both review IDs.

**Constraint:** baseline N must equal treatment N (compare like-for-like). For `--lens=a,b` (treatment K=2), use `--lens=a` (baseline) — homogeneous K=1 with N=2 reviewers.

### Step 2 — Compare findings by fingerprint

Each finding has a stable `fingerprint` (per `.aivv/methodology.md` and `skills/aivv-fix/SKILL.md` wont-fix-registry pre-filter). Set-difference the two fingerprint sets to surface the three buckets:

```bash
BASELINE="$state_dir/review-<baseline-id>.json"
TREATMENT="$state_dir/review-<treatment-id>.json"

# Convergent catches (both configurations caught it)
comm -12 \
  <(jq -r '.findings[].fingerprint' "$BASELINE" | sort -u) \
  <(jq -r '.findings[].fingerprint' "$TREATMENT" | sort -u)

# Treatment-only catches (multi-lens caught, baseline missed) — the key data
comm -23 \
  <(jq -r '.findings[].fingerprint' "$TREATMENT" | sort -u) \
  <(jq -r '.findings[].fingerprint' "$BASELINE" | sort -u)

# Baseline-only catches (homogeneous caught, multi-lens missed) — counter-signal
comm -13 \
  <(jq -r '.findings[].fingerprint' "$TREATMENT" | sort -u) \
  <(jq -r '.findings[].fingerprint' "$BASELINE" | sort -u)
```

### Step 3 — Attribute treatment-only catches to specific lenses

For each treatment-only fingerprint, look up its `findings[].lens` attribution:

```bash
# Read fingerprints into a bash array (mapfile -t handles arbitrary characters
# and avoids the word-splitting fragility of `for fp in $unquoted_var`).
mapfile -t TREATMENT_ONLY_FPS < <(comm -23 \
  <(jq -r '.findings[].fingerprint' "$TREATMENT" | sort -u) \
  <(jq -r '.findings[].fingerprint' "$BASELINE" | sort -u))

for fp in "${TREATMENT_ONLY_FPS[@]}"; do
  # Use `tojson` so array-form `findings[].lens` (cross-lens-convergence) emits
  # as compact single-line `["code","sec"]` instead of multi-line indented JSON
  # that breaks the single-line aggregation below.
  lens=$(jq -r --arg fp "$fp" '.findings[] | select(.fingerprint == $fp) | .lens | tojson' "$TREATMENT")
  agreement=$(jq -r --arg fp "$fp" '.findings[] | select(.fingerprint == $fp) | .agreement' "$TREATMENT")
  desc=$(jq -r --arg fp "$fp" '.findings[] | select(.fingerprint == $fp) | .description' "$TREATMENT")
  echo "$fp | $agreement | $lens | $desc"
done
```

Expected output: `lens-domain-catch` findings emit `lens="sec"` (JSON-quoted single string from `tojson`); `cross-lens-convergence` findings emit `lens=["code","sec"]` (JSON-quoted array). Both render as single-line strings in the aggregation, machine-distinguishable by leading-character (`"` for string, `[` for array).

### Step 4 — Classify each treatment-only catch as TP / FP

After human review of each treatment-only catch:
- **True positive (TP)**: real defect that baseline missed → multi-lens added value.
- **False positive (FP)**: noise that baseline correctly avoided → multi-lens added cost (false alarm).
- **Unknown**: cannot be classified yet (e.g., needs runtime data) → skip; revisit later.

Log each classified outcome using the `false_positive` / `true_positive` kinds. Per per-invocation sharding contract, write to a per-invocation shard `<calibration_dir>/<lens>/<id>.jsonl` (pick any unique `<id>`, e.g. a timestamp, for this manual evaluation batch); the union reader picks it up. The `<lens>.jsonl` paths named in the routing bullets below refer to the same per-lens corpus — write to `<lens>/<id>.jsonl` shards, not the frozen legacy flat file.

**Routing the calibration write:**
- For `lens-domain-catch` findings: write one record to `<calibration_dir>/<finding-lens>/<id>.jsonl` (the single lens from Step 3's lookup).
- For `cross-lens-convergence` findings: write one record to **each** lens in the `findings[].lens` array — content is identical across copies EXCEPT the `lens` field, which carries the lens of the file each copy is written into (so `code.jsonl` carries `lens: "code"`, `sec.jsonl` carries `lens: "sec"`). The cross-lens identity is preserved by the duplication itself (the same finding fingerprint appearing in multiple per-lens corpora IS the cross-lens signal); the per-file `lens` field stays consistent with the file path so per-lens rates work without filtering by the `lens` field.
- For `intra-lens-convergence` findings (K×M case): write one record to `<calibration_dir>/<finding-lens>/<id>.jsonl` — routing identical to `lens-domain-catch` (single lens, no duplication). The epistemic signal that all M reviewers within the block agreed is recorded via the `agreement` field, NOT via duplication (duplication is reserved for the cross-lens identity). Eligible for `dual_<X>` / `n_way_<X>` calibration-kind selection in homogeneous-block sense — M reviewers with the same lens converging IS the same-lens N-reviewer agreement epistemic shape that the calibration-kind selection note below describes.

**Calibration kind selection:** **for cross-lens-convergence findings**, use the bare `false_positive` / `true_positive` kinds, NOT the `dual_<X>` / `n_way_<X>` family. The `dual_<X>` / `n_way_<X>` kinds are reserved for **same-lens N-reviewer agreement** (the homogeneous-case epistemic signal — N reviewers with the same lens agreeing; this includes the intra-lens-convergence K×M case per the prior bullet's routing rule). Cross-lens-convergence is semantically distinct (independent methodological frames converged); the cross-lens signal is preserved by the per-lens corpus separation (a cross-lens-convergence finding appearing in BOTH `code.jsonl` and `sec.jsonl` IS the cross-lens signal, machine-readable from the corpus structure). Conflating cross-lens findings with same-lens-N-reviewer findings under a shared `dual_<X>` kind would remove the deliberate machine-distinguishability between same-lens unanimity and cross-lens convergence.

**Note on orchestrator-side `review_meta` write:** AIVV's `/aivv` Step 7 dual-writes `review_meta` denominator records to ALL contributing lenses' corpora when a multi-lens dispatch fires, so no single lens's denominator is skewed. FP/TP outcome records remain orchestrator-routed to the first lens with a `lens_assignment` annotation. This protocol's Step 4 hand-routing is the canonical per-lens FP/TP routing convention; the orchestrator's first-lens routing for those records is a known limitation.

### Step 5 — Repeat until at least three evaluations

One evaluation is anecdotal; at least three real-diff evaluations are needed to make a credible case. Each evaluation is:
- 1 baseline run + 1 treatment run + classified treatment-only catches.

After at least three evaluations:
- Compare each lens's TP and FP rates with `/aivv-calibrate --lens=<lens>`.
- Read across the per-lens results to answer: did multi-lens lenses produce categorically different catches, or did they re-discover what the homogeneous baseline already found?

### Step 6 — Interpret the results

Three possible outcomes:

1. **Multi-lens adds value** — treatment produces TP findings the baseline missed, and these findings have lens-attributable patterns (e.g., the security-lens consistently catches injection bugs the code-lens misses).
2. **Multi-lens adds cost, not coverage** — treatment-only catches are all FPs, or all re-discoveries dressed in lens-specific language; homogeneous dispatch is the better choice for that lens pairing.
3. **Multi-lens needs better consensus** — treatment produces real TP findings, but the consensus-synthesis layer cannot coherently combine cross-lens findings into a useful report.

## When to inspect

- Before a version bump — quick sanity check that no pattern of false-positives is concentrated in one area.
- When the prompt or methodology changes — re-read recent records to see whether the change addresses prior FPs.
- When considering a new lens — the lens should have its own calibration file from first use.
- When running a multi-lens evaluation cycle — see the protocol section above.

## `fix_introduced_bug` vs `bad_fix` — which kind to use

`fix_introduced_bug` is **auto-emitted** by `/aivv-fix` Step 6 verifier when a within-cycle regression's `file` matches a prior-cycle `changes_summary[].file` (machine-detected; no human narrative). Fields are all machine-emittable: `original_fix_finding_id`, `regression_summary` (verifier-output one-liner), `caught_by_round`, `predecessor_review_id`.

`bad_fix` is **manually recorded** by `/aivv-calibrate` after post-ship dogfood evidence confirms a regression was introduced by a fix. Human narrative required in `fix_regression` + `root_cause_of_bad_fix` fields.

Both kinds MAY exist for the same regression event:
- One auto-emitted by Step 6 within the invocation that introduced the regression
- One manually recorded later after dogfood evidence accumulates

**Analytics aggregators MUST dedupe:**
- by `original_fix_finding_id` (for `fix_introduced_bug` records)
- by `finding` summary substring-match (for `bad_fix` records)

to avoid double-counting cross-kind. Example jq query:

```bash
# Count unique regressions across both kinds:
cat ./code.jsonl | jq -s '
  (map(select(.kind == "fix_introduced_bug")) | unique_by(.original_fix_finding_id) | length) +
  (map(select(.kind == "bad_fix")) | unique_by(.finding) | length)
'
```
