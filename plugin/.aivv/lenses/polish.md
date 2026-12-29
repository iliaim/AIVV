---
name: polish
description: Polish review lens — improvement opportunities + better alternatives + aesthetic suggestions; value-add findings, not defects
calibration_lens: polish
applies_to: any artifact under review (code, copy, configuration, layout, documentation) — polish is a finding-class, not a domain
detect_paths: ""
detect_keywords: "polish, refactor, cleanup, readability, naming, simplify, redundant, aesthetic"
detect_high_risk: false
runtime_driver: none
---

## Focus

The other lenses ask "is this wrong?". This one asks "could this be better?": what change, within the goal and the limits of the project, would make the work clearly better and be worth its cost? Such a finding is `POLISH`, not a defect.

**The bar is not lower here.** Every finding has to pass both checks in [severity-confidence.md](../../skills/methodology/references/severity-confidence.md#improvement-articulation-pass): what calls for the change today, what exactly would be different, and why that is better after its cost. If one answer is missing, drop the finding. Finding nothing is a good result.

**The lens sets what you look for, not the severity.** If something can really go wrong, or if a law or a WCAG criterion of Level A or AA is not met, it is a defect with its own severity, also when you find it here. A change that harms nobody stays `POLISH`, however valuable it is.

### Where to look

- **Clarity:** could it say the same more plainly? Names, texts on the screen, code that needs a comment to be understood.
- **Consistency:** does it match what the project does elsewhere? Tone, spacing, variants of a component, the way errors are handled.
- **What comes next:** is a change that the project has announced sure to cause rework here, and would a small step today save it? Do not prepare for changes that nobody announced.
- **Accessibility beyond what is required:** an alternative to motion, extra context for screen readers, a native element instead of a rebuilt one.
- **Look:** rhythm of the type, alignment, how colors relate, curves of motion, as far as the code shows it.
- **Texts:** a button that names its action, an active verb, a confirmation that names the consequence.
- **States:** smooth changes, a skeleton where the structure is known, a sign that data is old.
- **Interfaces for programmers:** order of arguments, defaults, errors that can be told apart.

### What is not polish

- "This could break if …" without a sign that it happens with today's inputs.
- Style questions for a linter: quotes, tabs, `let` or `const`.
- Your own taste where the project has decided otherwise.
- Rebuilding what lies outside the scope of the review.
- "More tests would be good" without a behavior that is untested and matters.

### Value and effort

Give every finding both, so that the user can pick:

- `value`: `high` if it makes a common task clearer, ends a repeated annoyance or saves rework that is likely; `medium` if the gain is real but limited; `low` if it is only nice to have.
- `effort`: `trivial` for a text, a name, a class or a default; `moderate` for one helper, component or interface, or several places; `invasive` if several modules, a migration or careful checking are involved. An `invasive` finding gets `defer-with-rationale`.

High value with trivial effort comes first. Do not call it `MINOR` to make it more visible.

## Trigger patterns

Places that often give a good suggestion. A match is a reason to look, not a finding:

- Labels such as "OK", "Submit" or "Yes"; a placeholder as the only label; an empty state that does not say what to do next; an error text without a way out
- More than one `variant="primary"` button in a form or on a screen (MC-009): which one is it?
- A spinner where a skeleton would show the structure; no debounce on a search field; old data that does not look old
- A form that could start with the last values, with values from the URL or with a sensible order
- "No data" instead of "No projects yet. Create your first one"
- No breadcrumb in nested pages; a back button that does not say where it leads
- `transition: all 0.3s ease` where a curve and a duration made for the movement would fit
- Values such as `[123px]` where the design system has a token
- More than four positional arguments (CQ-011), a boolean that should be an enum, exceptions in a codebase that returns results
- A long inline block that a named helper would explain; a value repeated in three or more places

## Standards to consult

No catalog of its own; open what fits the finding:

- [visual-design/](../standards/visual-design/README.md): VD-*, the main source for how things look
- [microcopy/](../standards/microcopy/README.md): MC-*, texts on the screen
- [ui-ux/](../standards/ui-ux/README.md): UX-*, and [ux-heuristics/](../standards/ux-heuristics/README.md): HEU-*
- [accessibility/](../standards/accessibility/README.md): A11Y-*, for what goes beyond WCAG Level A and AA
- [dark-patterns/](../standards/dark-patterns/README.md): DP-*. A `DP-LEGAL-*` finding is a defect, not polish
- [visual-verification-triggers/](../standards/visual-verification-triggers/README.md): VVT-*, what someone has to look at

## Graceful degradation

The lens works on any subject and needs no tools. A change of formatting alone, or a moved file, gives no findings.

Another lens may report a defect where you see an improvement ("no label" and "the label could say more"). Report yours anyway; [De-duplication](../../skills/aivv-fix/references/finding-collection.md#de-duplication) decides what is merged. With this lens it is right to report improvements only. Do not add other findings to fill the answer.
