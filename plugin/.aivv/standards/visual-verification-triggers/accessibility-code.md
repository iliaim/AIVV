# Accessibility Code (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-026: ARIA attribute additions or modifications

**When**: an `aria-*` attribute is new, changed or gone.

**Look at**, with a screen reader:
- It says the name, the role and the state that are meant
- It says a change in an `aria-live` part at the right moment, and only once
- Tab reaches nothing inside `aria-hidden="true"`

### VVT-027: Role or landmark changes

**When**: a `role`, `<main>`, `<nav>`, `<header>`, `<footer>` or `<aside>` is new, changed or gone.

**Look at**, in the list of landmarks of a screen reader:
- There is one `main`, and every large part of the page can be reached
- None is empty, and two of the same kind have different names

### VVT-028: Semantic element swap (div → button / a)

**When**: a `<div>` or `<span>` becomes a `<button>` or `<a>`, or the other way round.

**Look at**:
- Enter follows a link, Enter and Space press a button
- The focus is visible
- It looks as before: a `<button>` brings its own font, border, background and cursor

### VVT-029: tabindex changes

**When**: a `tabindex` is new, changed or gone.

**Look at**, with the Tab key:
- The order is the reading order. A value above 0 comes before everything else on the page
- Everything that can be used gets the focus, inside menus and tabs with the arrow keys, and nothing else does

### VVT-030: Language, direction, or locale attribute changes

**When**: `lang`, `dir`, the list of languages or their settings changed.

**Look at**:
- In a right to left language, the layout, the space and icons with a direction are mirrored
- The longest translation fits into buttons, menus and headings
- A screen reader reads each language with the right voice

### VVT-062: CSS `forced-colors` media-query handling

**When**: `forced-colors`, `forced-color-adjust` or system colors such as `CanvasText` are new or changed.

**Look at**, with two contrast themes of Windows (high contrast mode, forced colors), a dark and a light one:
- No text, border, icon or focus ring is invisible. `box-shadow` and gradients are gone, so what they showed needs a border or an outline
- An SVG icon with a fixed color keeps it. Can it still be seen?
- What has `forced-color-adjust: none` can be read in both themes

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/forced-colors
