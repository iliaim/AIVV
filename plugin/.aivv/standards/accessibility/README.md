# Accessibility (A11Y-*)

A part of WCAG 2.1 and 2.2, mostly Level A and AA: what the code itself can show.

**Passing these rules is not conformance with WCAG.** Many criteria have no rule here, for example 1.2.1, 1.3.4, 2.1.2, 2.4.4 and 2.5.1. Never call a clean result conformance, a lower legal risk or evidence for a VPAT.

| File | About |
|---|---|
| [document-language.md](document-language.md) | Title and language of the page |
| [semantic-structure.md](semantic-structure.md) | Headings, landmarks, lists, tables |
| [forms.md](forms.md) | Labels, errors, required fields, `autocomplete` |
| [interactive-elements.md](interactive-elements.md) | Buttons, links, targets |
| [images-media.md](images-media.md) | Text alternatives, video, audio |
| [aria/](aria/README.md) | ARIA, custom controls, differences between screen readers |
| [keyboard-focus.md](keyboard-focus.md) | Keyboard and focus |
| [color-motion.md](color-motion.md) | Color and movement |

A11Y-036 to A11Y-044 are the criteria that WCAG 2.2 added. A11Y-045 to A11Y-060 are patterns of the ARIA Authoring Practices Guide. A11Y-061 to A11Y-074 come from W3C's guidance for people with cognitive and learning disabilities, and from differences between screen readers.

**Severity:** `CRITICAL` stops people who use an aid, `MAJOR` makes a task much harder for them, `MINOR` is a deviation that they get over.

**Laws:** [COMP-LEGAL-06](../compliance/legal-risk.md) says whom the ADA covers and how it relates to WCAG.

## Only a Run Shows

- Contrast of text (1.4.3) and of controls (1.4.11) against what is really behind them
- Whether the focus can be seen (2.4.7) and is not covered (2.4.11, 2.4.12). The code shows whether there is a style for it (A11Y-030, A11Y-036 to A11Y-038).
- The size of a target after all styles (2.5.5, 2.5.8). The code shows sizes that are too small from the start (A11Y-040).
- Whether everything fits at a width of 320 CSS pixels (1.4.10)
- What a screen reader says, and whether the focus stays in a dialog and comes back
- The arrow keys in menus, tabs, lists and grids
- Flashes in a video or an animation (2.3.1), the quality of captions and audio descriptions (1.2.4, 1.2.5)
