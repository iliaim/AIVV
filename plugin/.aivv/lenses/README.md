# Lenses

A lens says what a reviewer pays special attention to. Every review also asks the questions of the [general checklist](../../skills/methodology/references/general-review-checklist.md). Choose lenses with `/aivv --lens=code,sec`, with one of the [`--full…` options](../../skills/aivv/references/review-shape-resolution.md#count), or with `default_lenses` in the [settings](../configuration.md). Without a choice it is `general`.

## Current lenses

| Lens | For |
|---|---|
| [`general`](general.md) | Everything: plans, documents, decisions, a whole session, code |
| [`code`](code.md) | Code: does it work, is it simple, is it in the right place |
| [`sec`](sec.md) | Security: input, permissions, secrets, dependencies |
| [`visual`](visual.md) | What people see, and whether everyone can use it (WCAG 2.1 and 2.2, Level A and AA) |
| [`ux`](ux.md) | Forms, waiting, errors, navigation, texts |
| [`polish`](polish.md) | Improvements only: appearance, texts, small things in code |
| [`user-journey`](user-journey.md) | Can someone who has never seen a feature find it and succeed? |
| [`compliance`](compliance.md) | Laws on privacy, consumers, children and accessibility, and WCAG Level AAA |
| [`i18n`](i18n.md) | Several languages, countries and directions of writing |

A reviewer has one lens and reads its page completely. A reviewer of another provider gets the page in its prompt.

## Adding a lens

A lens costs every reader another choice, so there should be a need for it. Answer these first:

1. Which findings are missed today?
2. Why did none of the lenses above find them? If one of them could, add a line there instead.
3. Which project will use the new lens within a month?
4. Does it work without other plugins or tools?

Then write `<name>.md` in this folder. AIVV finds it by its name.

```markdown
---
name: <name>
description: <what it is for, in one line>
detect_paths: "<files it is for, as Git patterns, separated by commas>"
---

## Focus
What to look for, with the IDs of the rules.

## Severity anchors
What makes a finding of this kind severe.

## Standards to consult
Which rule files to open, and when.
```

`detect_paths` is used when AIVV [chooses lenses by itself](../../skills/aivv/references/review-shape-resolution.md#choose-lenses-automatically). `high_risk_paths`, which `sec` and `compliance` have, names files that are always worth the lens. Add a line to the table above, and try the lens on real changes, some with a known defect and some without.
