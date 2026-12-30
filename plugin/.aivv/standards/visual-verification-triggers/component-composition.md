# Components and Layout (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-010: Swapped layout primitive or wrapper component

**When**: an outer element or wrapper is replaced by another, for example `<div>` by `<section>`, `<Box>` by `<Stack>` or `<Container>` by `<Grid>`.

**Look at**:
- The space around and inside it is as before
- Buttons, fields and texts inside still line up

### VVT-011: Children prop / slot restructure

**When**: children or slots (`<slot>` in Vue or Svelte) are reordered, wrapped or unwrapped, also through `React.Children.map`.

**Look at**:
- The parts stand in the right order
- The first and the last part have the right margins, lines and corners. A new wrapper changes what `> *`, `:first-child`, `:nth-child()` and grid areas hit

### VVT-012: Portal, teleport, or detached-DOM usage

**When**: `createPortal`, `<Teleport>` or `document.body.appendChild` is new or changed.

**Look at**:
- It has the colors and fonts of the theme, in light and in dark mode
- The keyboard gets into it and out again
- On a small screen one can scroll to its end

### VVT-013: Conditional rendering of layout regions

**When**: a part of the page now depends on a condition: `{condition && <Region />}`, a ternary, a feature flag.

**Look at**:
- The page with and without that part: no empty box, no collapsed column
- Switching between the two: nothing flashes or jumps

### VVT-067: HTML `<dialog>` element + `.showModal()` / `.show()` API

**When**: `<dialog>`, `showModal()`, `show()`, `close()`, `closedby`, `::backdrop` or `<form method="dialog">` is new or changed. For Radix, Headless UI and the like, use VVT-019.

**Look at**:
- It lies above everything (top layer), also above a sticky header, toasts and floating buttons, and fits on a phone. Its backdrop looks right
- The focus starts at a sensible place, not on "Delete". Tab does not reach the page behind. It may pass through the browser's own bar, that is normal
- After closing, the focus is back on the button that opened it, or at a sensible place if that button is gone
- Escape closes it. A click outside does so only with `closedby="any"` or code for it
- There is no scroll lock: the page behind can still scroll. Is that all right?
- After "OK" or "Save", the page has taken the answer: `<form method="dialog">` only closes the dialog
- With `show()` there is no backdrop, Escape does nothing, and the page behind stays in use: is that meant?
- With a popover, a toast or full screen at the same time: `showModal()` closes a `popover="auto"`, and a toast outside the dialog cannot be clicked, even if it lies on top
- A screen reader says its name and "dialog"
- In an `<iframe>`, only the iframe is blocked

**Source**: https://developer.mozilla.org/en-US/docs/Web/API/HTMLDialogElement/showModal

### VVT-074: New major version of a CSS framework, component library, icon set or font package

**When**: `package.json` or a lockfile gets a new major version of such a package, for example Tailwind 3 to 4, or of the company's own design system. Its defaults change although no line of the project does.

**Look at**, before and after, on the main pages, a form and a dialog:
- Borders, focus rings, shadows, rounded corners, spacing and placeholder text. In Tailwind 4, a border without a color takes the text color, and `ring` is 1 px wide instead of 3 px
- What the reset of the package touches: headings, lists, buttons, form fields, dialogs. In Tailwind 4, a `<dialog>` is no longer in the middle
- A phone: in Tailwind 4, `hover:` does nothing there
- Icons: none is missing, and size and line width are as before. Fonts: weights and line height are as before
- The oldest browser that the project supports. Tailwind 4 does not work before Safari 16.4, Chrome 111 and Firefox 128

**Source**: https://tailwindcss.com/docs/upgrade-guide
