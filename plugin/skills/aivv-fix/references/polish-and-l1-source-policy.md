# Improvements and Findings About a Law

## Improvements (`POLISH`)

`fix_apply_policy.improvement` decides whether they are fixed: `auto`, `ask` (the default) or `skip`, as
[Step 4](apply-policy-and-gates.md#5-ask-or-go-on) says. `--apply-all-polish` means `auto` for one run and wins over the
settings.

An old settings file can have `apply_polish_mode` instead. `always` means `auto`, `ask` means `ask`, and `never` means `skip`.
It counts only if no settings file has `fix_apply_policy.improvement`.

## L1-source detection logic

This is the only definition of L1; other files refer to it. L1 marks a finding that rests on a law, or on a WCAG criterion of Level A or AA, the levels that laws refer to. No program decides this: decide it when you read the finding.

A finding is L1 when at least one of these is true:

1. Its `rule_id` is a `COMP-LEGAL-*` or `DP-LEGAL-*` rule.
2. Its `rule_id` is an `A11Y-*` rule that names a WCAG success criterion of Level A or AA (see the rule's **WCAG** line).
3. Its `summary`, or a `source_ref` or `excerpt` in `grounded_by`, cites such a criterion, a law or the body that enforces it, such as the GDPR, the DSA, the ADA, Section 508 or the FTC.

These do not make a finding L1: a WCAG criterion of Level AAA, the ARIA Authoring Practices Guide (APG), guidance on cognitive accessibility (COGA), any other best practice, or the word "legal".

What follows from it:

- `/aivv` always shows an L1 finding, whatever `severity_threshold` says
  ([Show the Result](../../aivv/references/native-solo.md#7-show-the-result)).
- `/aivv-fix` asks the user before it fixes one, also with `auto` and `--apply-all-polish`, and never leaves one out because of
  `skip`. It goes on without a question if `project_context` in the settings shows that the law does not apply here.
- [Another round](../../../.aivv/outer-loop.md) does not start because of one: people have to decide about it.
