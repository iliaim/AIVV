---
name: visual
description: User interfaces - components, forms, styles, and accessibility up to WCAG 2.2 Level AA
detect_paths: "**/*.tsx, **/*.jsx, **/*.vue, **/*.svelte, **/*.html, **/*.css, **/*.scss, **/*.less, **/*.sass, **/components/**, **/*.stories.*"
---

## Focus

Does the interface work, and can everybody use it? You judge from the code. If your prompt names results of a run, use them. Without them, do not claim a measured contrast, a size on the screen or a result of axe-core.

### Components

- A required prop is missing, or an optional one is `undefined` and nobody handles that.
- An input changes between controlled and uncontrolled.
- A handler or effect uses old values: something that `useEffect`, `useCallback` or `useMemo` reads is missing from its dependencies. Refs, state setters and `useEffectEvent` functions do not belong there.
- A list can be sorted or shortened, but its `key` is the index or is not unique.
- A custom input does not pass on `ref`. In React 19 `ref` is a normal prop.
- `dangerouslySetInnerHTML` without a sanitizer. The `sec` lens reports it too.

### Forms

- Every input has a label that is linked to it. A placeholder is not a label.
- An error stands at its field, is linked to it with `aria-describedby`, and is not shown by color alone.
- A button with only an icon has a name.
- What looks disabled is disabled, by the attribute and not only by its style.
- Email, name, phone and address have `autocomplete`.

### Accessibility

- `<html lang>` is there (A11Y-001). Headings skip no level. There is one `<main>`, and `nav`, `header`, `footer` and `aside` mean what they say.
- Images have an `alt`, an empty one if they only decorate. It does not repeat the text beside them.
- What acts is a `<button>`, what leads somewhere is an `<a>` with a real address. A `<div onClick>` needs `role="button"`, `tabIndex={0}` and the keys, and a `<button>` is simpler.
- No `tabindex` above 0. The focus is always visible: `outline: none` needs a replacement.
- A modal is a `<dialog>` opened with `showModal()`, or has `role="dialog"`, `aria-modal="true"` and holds the focus. On closing, the focus goes back.
- Color is never the only sign.
- Native elements come before ARIA. Wrong ARIA is worse than none.
- Large movements respect `prefers-reduced-motion`, however short they are. What moves by itself for more than five seconds can be paused. Sound does not start by itself, or it can be stopped at once.

### Styles

- A state changes the size of an element, such as `p-2` to `p-4`, so that everything after it jumps.
- Body text in `px` ignores the font size that the reader has set in the browser; `rem` does not.
- A value such as `[123px]` where the design system has a token.

### What someone has to look at

A change that fits a [VVT-* rule](../standards/visual-verification-triggers/README.md) needs a look at the rendered page. Say what to look at and the ID, where you say [what you could not check](../../skills/methodology/references/runtime-visual-verification.md#what-someone-has-to-look-at). It is not a finding. Common triggers:

- Positioning (`position`, `top/right/bottom/left`): VVT-001
- `z-index`: VVT-002
- `transform`, `filter`, `perspective`, `will-change` or `opacity` on a layout ancestor: VVT-003
- Breakpoints and media queries: VVT-004
- Flex and grid structure: VVT-005
- Swapped layout or wrapper component: VVT-010
- New major version of a CSS framework, component library, icon set or font package: VVT-074

For any other change, find the ID in the files that the README names; do not guess.

## Severity anchors

The level of a WCAG criterion is not the severity. What counts is whether someone is stopped, and how many get there. If your prompt has results of axe-core from a run, RTV-AXE-02 in [runtime-visual.md](../standards/runtime-visual.md) gives the severity.

With the severity model `impact_likelihood`, use these levels. Otherwise they only help you to judge.

**`impact_tier`**

- `CATASTROPHIC`: the main task cannot be done, the focus is caught without a way out, or a legal, financial or irreversible step cannot be completed.
- `SEVERE`: an important form, dialog or menu, or the way with a screen reader or keyboard, works only with a trick that nobody would guess.
- `MODERATE`: layout, labels, focus or movement confuse, but the task can be done.
- `NEGLIGIBLE`: it only looks different.

**`likelihood`**

- `CERTAIN`: on the first view, on every visit to a main page, or in every use of a control that people need.
- `PROBABLE`: at common screen sizes, in common variants, in ordinary use of a form or dialog.
- `POSSIBLE`: only at one screen size, with unusual content, after an error, or with a rare aid.
- `UNLIKELY`: only in a story, a test or a feature that is switched off.

## Standards to consult

- [accessibility/](../standards/accessibility/README.md): A11Y-*
- [ui-ux/](../standards/ui-ux/README.md): UX-*, forms, navigation, errors, waiting, checkout, tables, search
- [visual-design/](../standards/visual-design/README.md): VD-*, how it looks. Mostly `POLISH`; a rule says so where it is more, such as VD-TYPE-06, VD-SPACE-04 and VD-MOTION-12
- [dark-patterns/](../standards/dark-patterns/README.md): DP-*, tricks that work against the user
- [visual-verification-triggers/](../standards/visual-verification-triggers/README.md): VVT-*, what someone has to look at
- [runtime-visual.md](../standards/runtime-visual.md): RTV-*, only with results of a run
