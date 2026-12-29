# Severity And Confidence

Read this before you give a finding its severity or its confidence, or recommend a change. How bad it is, how sure you are and whether a change is worth it are three separate questions.

Contents:
- [Severity](#severity)
- [Confidence](#confidence)
- [Improvement-articulation pass](#improvement-articulation-pass)
- [Proportional-remediation gate](#proportional-remediation-gate)
- [Impact × likelihood and project context](#impact--likelihood-and-project-context)

## Severity

| Level | Meaning |
|---|---|
| `CRITICAL` | Severe harm that can really happen: lost or corrupted data, a security hole someone can use, lost money, a crash or the failure of a core function, harm to people or to their privacy. |
| `MAJOR` | A serious problem in behavior, performance, security, operation or structure, or an important goal of the work is not met. |
| `MINOR` | A real defect that someone can reach, with a small and limited effect. |
| `POLISH` | No defect, but an improvement that passes the two checks below. |

- When you review anything but code with the `general` lens, [its own levels](../../../.aivv/lenses/general.md#severity-anchors) replace this table.
- That the work goes against a decision does not set the severity. What follows from it does.
- An odd pattern or a preference that harms nobody is not `MINOR`. It is `POLISH` or nothing.
- An observation, a question or praise belongs in your text. It is not a finding.

## Confidence

| Level | Meaning | Write it as |
|---|---|---|
| `HIGH` | You checked it, and the evidence shows it. | A fact. Name what you did not check. |
| `MEDIUM` | Likely, but it depends on something you could not see. | "This appears to cause …" |
| `LOW` | A suspicion that deserves a look. | A question. |

- Leave out a defect that is both `LOW` and `MINOR`. It is noise.
- If you had to infer what the work is meant to do, `MEDIUM` is the most, unless the code, a test or a run shows by itself that users are harmed. If nothing tells you, use the category `clarification-needed` or the next step `investigate-first` or `document`, not `fix-now`.
- If the author gave a reason ("by design", "do not change", a decision record), you need evidence against it. Without it, `LOW` is the most.

## Improvement-articulation pass

For every finding that does no harm with the texts, screens and data the project really has today. Answer each question in a sentence or two:

1. **Present need:** what calls for the change today: an input, a requirement, proven work to keep it up? This goes into `present_problem`.
2. **Improvement:** what exactly would be different? This goes into `simplest_viable_correction`.
3. **Value:** why is that better, after the cost of making, testing and keeping it? This goes into `impact`.

With all three answers, report it as `POLISH`. If one is missing, drop it, and do not call it `MINOR` instead. "It could break in some edge case" is a reason to drop it.

## Proportional-remediation gate

**No complexity without a verified present need and a positive net value.** This holds for every change you recommend, whether it repairs a defect or improves something. Fill in the four texts of `proportional_remediation`:

- `present_problem`: what is wrong or hard today, with evidence. What might come later is not enough.
- `simplest_viable_correction`: the smallest change that solves it.
- `net_complexity`: what that adds or takes away: branches, files, layers, dependencies, settings, checks.
- `why_current_shape_insufficient`: why it is not enough to leave it alone or to change less.

For a defect, recommend the smallest correction that restores what is required. Drop an improvement if the four texts show no clear gain. Do not invent alternatives. If several are equally good, name them and leave the choice to the author. An improvement with `effort: invasive` gets `defer-with-rationale`.

## Impact × likelihood and project context

Only when your prompt names the severity model `impact_likelihood`: decide first whether it is a defect or an improvement. It is an improvement (`category: improvement`) only if the change keeps the behavior, nothing can plausibly go wrong today, and no standard or contract is broken. Missing tests do not prove that the behavior stays the same. Everything else, a case you cannot decide included, is a defect. Give it `impact_tier` and `likelihood` and take the severity from [this table](../../../.aivv/methodology.md#impact--likelihood-cell-map-defect-track-under-severity_model-impact_likelihood). A `Severity cell map` in your prompt replaces the cells it names.

When your prompt gives a project context:

- `deployment` says how many people are exposed: `personal` starts low, `internal` medium, and `public` can be high where customers or the internet reach it. If it is not declared, say what you assumed. That alone never makes a finding `CRITICAL`. Recommend declaring it only if it could change the severity.
- `data_classes`, `jurisdictions` and `compliance_targets` say which laws apply. A rule `COMP-LEGAL-*` or `DP-LEGAL-*` keeps its severity when the context fits the law, or when nothing is declared and the case plausibly falls under it. When the context rules the law out, name the source but do not use its `CRITICAL`.
