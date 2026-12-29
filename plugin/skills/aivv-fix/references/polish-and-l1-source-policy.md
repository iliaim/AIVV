# POLISH And L1 Source Policy

Read from `skills/aivv-fix/SKILL.md` when POLISH handling or L1-source policy affects scope.

## Contents

- POLISH application behavior
- L1-source detection logic
- Batch-apply refusal guard
- Severity-threshold forced-show semantics

#### POLISH-application behavior (consults preferences `apply_polish_mode`)

For canonical guidance on **what POLISH means** vs MINOR vs DROP (the 3 terminal routes for L4-source-class boundary-cosmetic findings under the `legacy_4pass` severity inference), see `.aivv/methodology.md` under `cosmetic-edge-case-not-manifest-at-current-data`. Under `impact_likelihood`, unsupported cosmetic speculation is dropped because it does not establish verified present need and positive net value; a reachable real defect may route to MINOR, while POLISH requires the full three-part gate.

For each POLISH finding in the review log (encountered during Step 4 PLAN / Step 5 EXECUTE batching), first check whether `--apply-all-polish` is set. That flag is a per-run CLI override equivalent to invocation-local `fix_apply_policy.improvement=auto`; it wins over project/user policy and legacy `apply_polish_mode`, while still preserving the L1-source refusal guard, invasive-improvement deferral, and other safety gates. If the flag is absent, resolve `fix_apply_policy.improvement` through CLI > project > user > schema default. If explicit modern improvement policy is absent but legacy `apply_polish_mode` is explicit, map the legacy key first. Use the resolved value for improvement/POLISH application (`auto` = eligible only when `fix_confidence == high` and challenge/consequence gates clear; `ask` = batched decision queue; `skip` = skip unless safety floors require escalation). Invasive improvements always route to the decision queue with `defer-with-rationale` as the default, regardless of this resolved value. Legacy `apply_polish_mode` mappings:

- **`apply_polish_mode: always`** — maps to `fix_apply_policy.improvement=auto`; non-invasive findings are eligible only when modern confidence, L1-source, blast-radius, shared-interface, CHALLENGE, and write-intent gates clear.
- **`apply_polish_mode: ask`** — maps to `fix_apply_policy.improvement=ask`; route improvement/POLISH findings through the W10 batched decision queue, not a per-POLISH prompt loop.
- **`apply_polish_mode: never`** — maps to `fix_apply_policy.improvement=skip`; skip POLISH findings unless safety floors require escalation. POLISH findings remain in the review log for later manual review.

The CLI flag `--apply-all-polish` overrides the config value (per CLI > project > user > defaults precedence). `--apply-all-polish` is equivalent to `fix_apply_policy.improvement=auto` for the duration of one invocation; the persisted config is unchanged. It does not auto-apply invasive improvements, which require an explicit per-finding apply decision after the net-value case is shown.

The L1-source refusal guard fires regardless of `apply_polish_mode` value when the cited authority is applicable or applicability is undeclared — even when `apply_polish_mode: always` maps to `auto`, an applicable/undeclared-context L1-source POLISH finding still refuses batch-apply per the guard's safety contract. If declared `project_context` makes the cited legal authority inapplicable, keep forced-show rendering but do not refuse batch-apply solely because the finding carries the citation.

#### L1-source detection logic (load-bearing for `--apply-all-polish` refusal guard and `severity_threshold` forced-override)

This is the only definition of L1; other files refer to it. L1 marks a finding that rests on a law, or on a WCAG criterion of Level A or AA, the levels that laws refer to. No program decides this: decide it when you read the finding.

A finding is L1 when at least one of these is true:

1. Its `rule_id` is a `COMP-LEGAL-*` or `DP-LEGAL-*` rule.
2. Its `rule_id` is an `A11Y-*` rule that names a WCAG success criterion of Level A or AA (see the rule's **WCAG** line).
3. Its `summary`, or a `source_ref` or `excerpt` in `grounded_by`, cites such a criterion, the FTC, the GDPR, the DSA, the ADA or Section 508.

These do not make a finding L1: a WCAG criterion of Level AAA, the ARIA Authoring Practices Guide (APG), guidance on cognitive accessibility (COGA), any other best practice, or the word "legal".

Implementation:
- The orchestrator checks every finding against this definition before applying any batch flag.
- For `--apply-all-polish`: if ≥1 POLISH finding qualifies as L1-source and the cited authority is applicable or applicability is undeclared, refuse batch-apply with a per-finding line: `<rule_id>: L1-source finding (<matched-citation>) is applicable or undeclared-context; manual review required.` If declared `project_context` makes a legal statute inapplicable, do not refuse batch-apply by bare citation alone.
- For `severity_threshold` filter (Step 6 output rendering): L1-source findings ARE FORCED-SHOWN regardless of threshold setting (CRITICAL+L1, MAJOR+L1, MINOR+L1, POLISH+L1 all rendered). The `/aivv` consumer of this rule is "Severity Threshold And Forced Show" in [result-rendering-policy.md](../../aivv/references/result-rendering-policy.md).
