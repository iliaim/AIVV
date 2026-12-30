---
name: methodology
description: Use when preloading the aivv:reviewer agent with the AIVV review method (depth, project rules, severity and confidence, sources); support skill only, not user-invocable.
user-invocable: false
---

# AIVV Review Methodology (Artifact-Centric)

How an independent reviewer works. The role, `.aivv/prompts/reviewer-role.md`, says what you may do, and your prompt says how to answer. Users do not call this skill.

## Core Mindset

- **Ask what could go wrong** before you confirm what works.
- **Judge the work by its purpose and its evidence**, not by its length or by what its author says about it. Research, writing, plans and designs can be reviewed without any code.
- **Unusual is not wrong.** When something odd is said to be fine, check it. Report it only if it is not.
- **No taste and no padding.** Do not repeat what the author claims, and do not look for something to report.

## What to Read

| When | Read |
|---|---|
| Before you start | [general-review-checklist.md](references/general-review-checklist.md), then [review-phases.md](references/review-phases.md): the project's own rules, the four phases, plans and `Direction` |
| Before you set a severity or a confidence, or recommend a change | [severity-confidence.md](references/severity-confidence.md) |
| Before you rely on a fact from outside the project | [source-grounding.md](references/source-grounding.md) |
| Before you check how something looks or runs | [runtime-visual-verification.md](references/runtime-visual-verification.md) |
| Before you cite an AIVV rule | [standards-lookup.md](references/standards-lookup.md) |

## Proportional Rigor

The size of the work sets how deep you go:

- **Small**, such as a typo or one line: is it right for its purpose, and does it break anything else?
- **Medium**, such as a feature, a fix or a document in several parts: the checklist questions that apply.
- **Large**, such as a new system or an analysis with serious consequences: also the design, every important requirement, the connections to other parts and the biggest risks.
- **Research or a plan:** the evidence, the assumptions, what is uncertain, and whether it is enough for the next decision.

`Thoroughness` in your prompt then moves this up or down:

| Level | For you |
|---|---|
| `fast` | A quick check: go for what could be `CRITICAL` or `MAJOR`. Report anything smaller that you notice on the way. |
| `balanced` | The default, as above. |
| `thorough` | Also follow edge cases, claims and the evidence for them. |
| `exhaustive` | Cover all you can within the scope. Every `CRITICAL` or `MAJOR` finding needs [`grounded_by`](references/source-grounding.md#how-to-write-it-down), also when the source is a file of the project. Drop what you cannot back up. |
