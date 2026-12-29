# Newer Browser Features (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-031: CSS container queries (`@container`, `container-type`, `container-name`)

**When**: a container query or one of these is new or changed, also as Tailwind `@container` or `@md:`.

**Look at**:
- The component in every place where it stands, such as a sidebar and the main column, and at the container widths where it changes. The width of the screen does not count
- It has not collapsed: `container-type: size` without a height is 0 px high, and `inline-size` in a flex row can be 0 px wide
- Inside two containers, it follows the right one. Without a name that is the nearest

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries

### VVT-032: CSS `:has()` selector usage

**When**: a selector with `:has()` is new or changed.

**Look at**:
- Nothing else that has the same structure looks different, also on other pages
- With `body:has()` or `*:has()`, typing and scrolling stay fast on a slow device

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/:has

### VVT-033: CSS cascade layers (`@layer`)

**When**: `@layer` or an `@import` with `layer()` is new, or the order of the layers changed.

**Look at**:
- Pages and components that the change does not mention look as before, also those of other packages: styles outside of all layers win over every layer, whatever their specificity
- The same for styles with `!important`: for them the order of the layers turns around

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@layer

### VVT-034: CSS logical properties (`*-inline-start`, `*-block-end`, etc.) replacing physical (`left`, `top`)

**When**: `left`, `right`, `top`, `bottom`, `width` or `height` became a logical property such as `margin-inline-start` or `inset-block-end`.

**Look at**:
- In a left to right language nothing changed
- With `dir="rtl"`, all of it is mirrored, and no space or line stayed on the old side
- With vertical text, if the project has it, the sides are right

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values

### VVT-035: CSS anchor positioning (see VVT-073)

Same trigger as [VVT-073](css-styling.md); use and cite that one.

### VVT-036: CSS subgrid (`grid-template-columns: subgrid`, `grid-template-rows: subgrid`)

**When**: `subgrid` is new or changed.

**Look at**:
- Cards with short and with long content side by side: titles, texts and buttons stand on the same lines

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Subgrid

### VVT-037: CSS / JS view transitions (`document.startViewTransition`, `view-transition-name`, `@view-transition`, framework wrappers)

**When**: one of these is new or changed, or `<ViewTransition>` in React, `viewTransition` in Next.js or `<ClientRouter />` in Astro.

**Look at**:
- Go to the next page or state and back: no flicker, and nothing jumps at the start or the end (layout shift)
- In a list, there really is movement: if two visible elements have the same `view-transition-name`, the browser skips it
- Without support, the page changes at once and everything works
- With reduced motion, nothing slides or zooms

**Source**: https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API

### VVT-038: CSS `aspect-ratio` property additions or changes

**When**: `aspect-ratio` is new or changed.

**Look at**:
- The place of an image, video or iframe is kept before it loads: no layout shift (CLS)
- On a phone the ratio still holds. A box with a lot of text grows higher than its ratio

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/aspect-ratio

### VVT-039: HTML `popover` attribute / Popover API usage

**When**: `popover`, `popovertarget`, `showPopover()` or `:popover-open` is new or changed.

**Look at**:
- It opens at its button, on a phone too. Without its own position it stands in the middle of the screen
- Escape and a click outside close it, except with `popover="manual"`
- The focus stays on the button unless something inside has `autofocus`. The next Tab goes into the popover
- With a modal dialog: opening one closes the popover. A `manual` one outside the dialog, such as a toast, cannot be clicked then
- A screen reader says what opened

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/popover

### VVT-040: HTML `inert` attribute additions

**When**: `inert` is new, or a script sets or removes it.

**Look at**:
- Tab, mouse and screen reader skip the part
- One can see that it is out of use. The browser itself does not show it
- The button that ends this state is not inside the part, and afterwards everything works again

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inert

### VVT-041: CSS native nesting (`& selector` inside a rule)

**When**: a `.css` file that no Sass, Less or PostCSS plugin handles has a rule inside a rule.

**Look at**:
- All parts of the component look as before. `&__title` does nothing in plain CSS: that is a finding
- States and exceptions still win. In `#a, .b { & i {} }` the inner rule is as strong as with `#a`, for `.b` too

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_nesting/Nesting_and_specificity

### VVT-042: CSS `content-visibility` property (`auto`, `hidden`, `visible`)

**When**: `content-visibility` or `contain-intrinsic-size` is new or changed.

**Look at**:
- Scroll fast and drag the scrollbar: nothing jumps, and no part stays empty
- An anchor link to a place further down the page ends at the right place
- With `hidden`, find in page (Ctrl+F), Tab and a screen reader do not reach the part: is that meant?

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/content-visibility
