---
name: ux
description: How it feels to use - clear texts, every state, feedback, a way back
detect_paths: "**/*.tsx, **/*.jsx, **/*.vue, **/*.svelte, **/*.html, **/forms/**, **/form[-_.sA-Z]*, **/*[-_.]form[-_.s]*, **/*Form[-_.sA-Z]*, **/*wizard*, **/*onboarding*, **/*checkout*, **/*dialog*"
---

## Focus

Can people see what happens, do they understand the words, and can they get back? Walk their path as your role describes, not the diff. This lens starts where they have already found the feature. Whether they find it is a question for `user-journey`.

Only texts and screens for users count, not notes for the people who work on the project.

### Texts

- A label names what the field holds ("Email"), and is not an instruction ("Enter your email"). A placeholder is no label: it is gone as soon as someone types (UX-002).
- A button says what it does ("Save changes", "Delete account"), not "OK" or "Submit" (MC-006).
- An error says what is wrong and what to do now, in the words of the user. No code, no stack trace, not just "Invalid input" (UX-005).
- An empty list says what will be here and how to start, not just "No data" (UX-010).
- A question before something that cannot be undone names the thing and the consequence: "Delete project Acme? This cannot be undone."
- Sentence case, unless the product has decided otherwise.
- Numbers and dates follow the reader's language. `Intl.NumberFormat('en-US')` in an app for several countries does not. Whether every text can be translated is a question for `i18n`.

### States

Every control and every view has a known set of states. The list is in [interaction-states/](../standards/interaction-states/README.md). For something new, check that each one is there:

- What takes longer than a second shows that it is working (a view: UX-008, a button: IS-001). `<Suspense>`, a loader of the route or the server can do that. What takes longer than ten seconds shows how far it is.
- A state such as `setLoading(true)` is really shown somewhere.
- A list has a look for loading, nothing, an error and content.
- A field error appears after the field was left or the form was sent, not at first sight and not while someone types. It stands at the field (UX-004).
- Deleting asks first or can be undone (UX-012).
- A change that is shown before the server has confirmed it is taken back if the server refuses.
- A message that disappears by itself stays long enough to read. An error or the only "Undo" does not disappear by itself (UX-013).
- A dialog holds the focus and gives it back, so that nobody loses their place.

### Order and choice

- Several steps show how far one is, and going back loses nothing.
- There is one main button per screen, dialog or form (MC-009).
- A suggestion by an AI can be accepted, refused and undone. It never changes a text silently.

### Known principles

Nielsen's heuristics (HEU-NN*), Shneiderman's rules (HEU-SCH*) and the "Laws of UX" (HEU-LUX-*) are in [ux-heuristics/](../standards/ux-heuristics/README.md). Turn each into a question that the code can answer: "visibility of system status" becomes "does something show that it is working when the answer takes longer than a second?". A famous name does not raise the severity.

## Severity anchors

What counts is whether people reach their goal, and how often they stumble. What disturbs them every time is worse than what they meet once.

With the severity model `impact_likelihood`, use these levels. Otherwise they only help you to judge.

**`impact_tier`**

- `CATASTROPHIC`: the main task cannot be done, something that cannot be undone happens easily by accident, or there is no way out.
- `SEVERE`: an important form, dialog or change of state misleads people, and they succeed only with a trick that nobody would guess.
- `MODERATE`: it costs them time, thought or repetition, but they succeed.
- `NEGLIGIBLE`: a deviation from a convention that costs nobody anything.

**`likelihood`**

- `CERTAIN`: everybody sees it at once or in every use.
- `PROBABLE`: it appears in ordinary use or in common variants.
- `POSSIBLE`: only after an error, with a rare role, or with an unusual amount of content.
- `UNLIKELY`: only in a test, a story or a hidden branch.

## Standards to consult

- [microcopy/](../standards/microcopy/README.md): MC-*, texts
- [interaction-states/](../standards/interaction-states/README.md): IS-*, states
- [ui-ux/](../standards/ui-ux/README.md): UX-*, forms, navigation, errors, waiting, checkout, tables, search
- [ux-heuristics/](../standards/ux-heuristics/README.md): HEU-*
- [dark-patterns/](../standards/dark-patterns/README.md): DP-*, tricks that work against the user
