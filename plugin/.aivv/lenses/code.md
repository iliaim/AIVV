---
name: code
description: Program code, settings, schemas and tests - does it work, is it simple, is it in the right place
---

## Focus

Every review of code asks the questions under [Code](../../skills/methodology/references/review-phases.md#code): edges, failures, cleanup, two things at once, input, tests. With this lens, go deeper in three ways.

**Does it work?** Do not stop at the changed lines. Follow each changed function to the places that call it and to what it calls. Do both sides still agree on types, units, empty values, errors and order? What happens to data that was saved, sent or cached before the change?

**Is it as simple as it can be?** Read [code-quality.md](../standards/code-quality.md) (CQ-*) when the change contains logic and not only markup or settings. It covers needless branches, layers and settings, repetition, and code that was moved instead of removed (CQ-025, which `git diff --numstat` shows).

**Is it in the right place?** Read [architecture.md](../standards/architecture.md) (AS-*) when files are new or moved, when one part imports another, or when a file or folder keeps growing. It covers the shape of modules, the same knowledge in several files, and dependencies.

Simplicity and structure are improvements unless something really goes wrong. Such a finding has to pass the [improvement check](../../skills/methodology/references/severity-confidence.md#improvement-articulation-pass), and gets the category `improvement`. Changes to the structure of several files are advice: `/aivv-fix` does not make them by itself.

## Severity anchors

The name of a rule or of a smell never raises the severity. What counts is the harm and whether real use gets there. An error that the compiler, a required check or an existing test is sure to catch is less likely to do harm than one that slips through.

With the severity model `impact_likelihood`, use these levels. Otherwise they only help you to judge.

**`impact_tier`**

- `CATASTROPHIC`: data lost or corrupted for good, confidential data shown to many or to another customer, an outage, unlimited loss of money, an update that breaks running systems.
- `SEVERE`: wrong permissions or data for real users, a wrong state that stays, an important task that fails, a weaker test that hides wrong behavior.
- `MODERATE`: wrong behavior in one place, a crash that can be contained, a part of a feature that fails, a problem of upkeep that has already caused a defect.
- `NEGLIGIBLE`: code that never runs, tests only, names and style, guesses about later upkeep.

**`likelihood`**

- `CERTAIN`: normal use gets there without unusual data, roles, timing or settings.
- `PROBABLE`: common variants, errors, data or roles get there, and nothing reliably catches it before.
- `POSSIBLE`: only rare roles, data, timing, imports or several conditions together get there.
- `UNLIKELY`: code that is switched off or never called, or something that a compiler, a check or a test stops for sure.

Examples: a missing check for `null` behind a feature that is switched off is `MODERATE` and `UNLIKELY`. A migration that silently damages records on the usual way to production is `CATASTROPHIC` or `SEVERE`, and `PROBABLE` or `CERTAIN`, however small the diff is.

## Standards to consult

- [code-quality.md](../standards/code-quality.md) and [architecture.md](../standards/architecture.md), as above
- For code of a user interface also [ui-ux/](../standards/ui-ux/README.md) and [accessibility/](../standards/accessibility/README.md)
