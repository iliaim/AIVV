# CSS and Styles (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-001: New or modified positioning rules

**When**: `position: absolute`, `fixed` or `sticky`, or `top`, `right`, `bottom`, `left` or `inset`, is new or changed, or `position: relative` is gone from a parent.

**Look at**:
- The element sits where it should, on a phone and on a desktop
- Nothing runs out of the page or overlaps something else
- A fixed bar or sticky header stays in place while scrolling, and covers no buttons on a small screen

### VVT-002: z-index changes

**When**: a `z-index` is new, changed or gone. It counts only inside its stacking context (VVT-003).

**Look at**:
- Dialogs, dropdowns, tooltips and toasts lie above the rest of the page, and nothing shows through them
- The focus ring of a control is not covered by what is next to it

### VVT-003: Transform, filter, or opacity added to a layout ancestor

**When**: an element that contains others gets `transform`, `translate`, `rotate`, `scale`, `filter`, `backdrop-filter`, `perspective`, `contain: layout` or `paint`, `will-change` or an `opacity` below 1.

**Look at**:
- A `position: fixed` element inside it still stays in place while scrolling. With all of these except `opacity` it moves with the ancestor, with `will-change` only if that names one of the others
- Dialogs, dropdowns and tooltips inside it are not cut off and not behind their neighbors: it starts a new stacking context

### VVT-004: Breakpoint additions or media-query edits

**When**: `@media` or `@container` rules are new or changed, or breakpoints in `tailwind.config.*`, `--breakpoint-*`, `theme.js` or `$breakpoint-*`.

**Look at**:
- A phone (below 640 px), a tablet (640 to 1024 px) and a desktop (above 1024 px)
- The changed breakpoint: one pixel below it, exactly at it and one pixel above it, nothing overlaps, is missing or shows twice
- For a container query, the widths in VVT-031

### VVT-005: Flex or grid structural changes

**When**: `display: flex` or `grid`, `grid-template-*`, `flex-direction`, `flex-wrap`, `gap`, `place-items`, `justify-*` or `align-*` changed, also as Tailwind classes such as `grid-cols-*`, `gap-*` or `items-*`.

**Look at**:
- Rows wrap where they should, with long words and with longer, translated text
- Columns keep their shape with very little and with very much content
- No width from phone to desktop has a horizontal scroll

### VVT-006: New or modified animations / transitions

**When**: `@keyframes`, `animation`, `transition`, framer-motion, GSAP or `element.animate()` (Web Animations API) is new or changed.

**Look at**:
- The movement is smooth, and nothing around it jumps. Animated `top`, `left`, `width` or `height` can cause a layout shift (CLS), `transform` and `opacity` do not
- With reduced motion it is gone or very short (VVT-054)

### VVT-007: Font, font-family, or font-loading changes

**When**: `@font-face`, `font-family`, a font preload, `@fontsource/*`, Google Fonts or `next/font` is new or changed.

**Look at**:
- The first visit on a slow network: layout shift (CLS) when the font arrives (VVT-053)
- Text in every language of the site: no letter, accent or symbol in another font or as an empty box
- Text still fits into buttons, menus and headings

### VVT-008: Color, contrast, or theme-token changes

**When**: `color`, `background`, `border-color`, color tokens (`tokens.*`, `theme.*`, CSS variables such as `--color-*`) or dark mode rules (`prefers-color-scheme: dark`, `.dark`) changed.

**Look at**:
- Contrast in light and in dark mode: 4.5:1 for text, 3:1 for large text, icons and the borders of controls. Measure against what is really behind it, such as an overlay
- Text stays visible on hover, on focus and when disabled

### VVT-009: Overflow, clip-path, or mask changes

**When**: `overflow`, `overflow-x`, `overflow-y`, `clip-path`, `mask` or `mask-image` is new or changed, also as Tailwind `overflow-*` or `truncate`.

**Look at**:
- Nothing people need is cut off (clipped) at the edge: focus rings, dropdowns, tooltips, long text
- `clip-path` and `mask` look the same in Chrome, Firefox and Safari

### VVT-048: CSS `@starting-style` rule additions

**When**: `@starting-style` is new or changed, or something that was `display: none` gets a `transition`, such as a popover, a `<dialog>` or a toast.

**Look at**:
- The entry animation plays every time, also after quick opening and closing. If the element just pops in, `@starting-style` probably stands before the normal rule
- The exit animation is right too: `@starting-style` does nothing for it
- With reduced motion it does not move. Without support it appears at once

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@starting-style

### VVT-049: CSS `field-sizing: content` declarations

**When**: `field-sizing: content` is new on an `<input>`, `<textarea>` or `<select>`.

**Look at**:
- An empty field is easy to see and click. Without a placeholder or `min-width` it is as narrow as the text cursor
- With a long text it stops at `max-width` or `max-height` and does not push its neighbors away (layout shift). With a fixed size it does not grow at all
- Without support it has a usable size

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/field-sizing

### VVT-050: CSS `text-wrap: balance` / `text-wrap: pretty` declarations

**When**: `text-wrap: balance` or `pretty` is new or changed, also as Tailwind `text-balance` or `text-pretty`.

**Look at**:
- Headings on a narrow screen: the lines are about equally long. Above 6 lines in Chrome and 10 in Firefox, nothing is balanced
- With `pretty`, a paragraph does not end with a single word on its last line (orphan), and a long article appears and scrolls without delay on a slow phone
- Nothing depends on where a line breaks: browsers differ

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/text-wrap

### VVT-053: CSS `font-display` descriptor additions or modifications

**When**: `font-display` is new or changed, also as `display=` in the address of a web font.

**Look at**, on a first visit with a slow network:
- `block`, and mostly `auto`: text can stay invisible for about 3 seconds
- `swap`: text shows at once in the fallback font and changes when the right one arrives. The layout shift stays small (CLS at most 0.1)
- `fallback`: the same, but after about 3 seconds the fallback font stays
- `optional`: the first visit may show only the fallback font. Look at the second visit too

**Source**: https://drafts.csswg.org/css-fonts-4/#font-display-desc

### VVT-054: CSS `prefers-reduced-motion` media-query handling

**When**: `prefers-reduced-motion`, in CSS, `matchMedia` or `useReducedMotion`, is new or changed, or new movement comes without it.

**Look at**, with reduced motion on:
- Every movement is gone or only a short fade. If one is left, a later CSS rule may win over the one for reduced motion
- Movement from scripts too (`element.animate()`, framer-motion, react-spring, GSAP): it does not follow the CSS rule by itself
- Nothing large slides, zooms or moves with the scrolling (parallax)
- One still notices what opened or changed

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion

### VVT-057: CSS `color-scheme` property + `<meta name="color-scheme">` additions or changes

**When**: `color-scheme` is new or changed, in CSS or as a `<meta>` tag.

**Look at**, with the system in light and in dark mode:
- Scrollbars, form fields, their dropdown lists and spelling marks are readable and fit the page. The page's own colors do not follow by themselves
- In dark mode the page loads without a white flash. For that, the `<meta>` tag stands before the styles
- An iPhone and an Android phone, not only a desktop

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/color-scheme

### VVT-058: CSS `light-dark()` color function

**When**: `light-dark()` is new or changed.

**Look at**:
- Each of these colors or images changes when the system goes from light to dark. Without a `color-scheme` that contains `dark`, the first one always shows
- The theme toggle of the site changes them too, and no part stays in the other theme

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/light-dark

### VVT-060: CSS `accent-color` property additions or changes

**When**: `accent-color` is new or changed.

**Look at**:
- Checkboxes, radio buttons, sliders and progress bars: the mark is easy to see on the new color, in light and dark mode, and also on an Android phone, where the browser does not correct it
- `auto` gives a different color on each operating system
- Controls in components inside also take the color. With `appearance: none` it does nothing

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/accent-color

### VVT-061: CSS `prefers-contrast` media-query handling

**When**: `prefers-contrast` is new or changed.

**Look at**, with high contrast on ("Increase contrast" on Apple devices):
- Text and borders are clearly stronger, in light and in dark mode. A good goal for text is 7:1
- With `less`, text still has 4.5:1
- A Windows contrast theme also matches `more`, `less` or `custom`: look at it together with VVT-062

**Source**: https://drafts.csswg.org/mediaqueries-5/#prefers-contrast

### VVT-066: CSS `appearance` property additions or changes

**When**: `appearance` or `-webkit-appearance` is new or changed on a form control, also in a CSS reset.

**Look at**:
- Every state is visible: unchecked, checked, hover, pressed, disabled. With `none`, a checkbox or radio button shows nothing and a `<select>` has no arrow until the project draws them, and `accent-color` does nothing
- The focus ring is there, with 3:1. Resets with `outline: none` or `all: unset` remove it
- A screen reader still says "checkbox" for one that is drawn as a switch
- A custom select (`base-select`): its dropdown list, with and without support

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/appearance

### VVT-068: CSS `oklch()` / `oklab()` perceptually-uniform color functions

**When**: `oklch()`, `oklab()`, `lch()` or `lab()` is new or changed, also in `color-mix()` or a gradient (`in oklch`).

**Look at**:
- Contrast, measured on the painted colors, in light and dark mode. Equal lightness in `oklch()` is not equal WCAG contrast
- Strong colors on a normal (sRGB) and a wide-gamut (P3) screen: the normal one cannot show them all and changes them
- Old and new palette side by side, also grays and pastels. The hue numbers of `hsl()` mean other colors: red is 0 there and about 29 in `oklch()`
- Gradients: no bands, no odd color in the middle
- A browser from before May 2023 shows the fallback color

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/oklch

### VVT-069: CSS scroll-driven animations (`animation-timeline`, `scroll-timeline-name`, `view-timeline-name`)

**When**: one of these, `scroll()`, `view()` or `animation-range` is new or changed, for example for parallax, a progress bar or a sticky header that shrinks.

**Look at**:
- The animation follows the scrolling smoothly in both directions, and starts and ends at the right place on a phone and a desktop
- It follows the right scroll container: `scroll()` takes the nearest one, such as a dialog, `scroll(root)` the page
- If nothing follows, `animation` probably stands after `animation-timeline` and resets it
- With reduced motion it is off. Without support it plays once or not at all, and nothing stays invisible

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/animation-timeline

### VVT-070: CSS `@scope` at-rule

**When**: `@scope` is new or changed.

**Look at**:
- The styles reach everything in the scope, also form fields in Safari, and stop at its limit. `color` and fonts still go past the limit, because they are inherited
- A component inside it, of the same or another kind, keeps its own look
- After a move from BEM or CSS Modules everything looks as before
- A part that appears later, by a click or hydration, is styled at once
- Without support the whole block is skipped: the page is still usable

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@scope

### VVT-071: CSS `interpolate-size` property

**When**: `interpolate-size` or `calc-size()` is new or changed, mostly for something that opens to `height: auto`, such as an accordion.

**Look at**:
- It opens and closes smoothly, with short and with long content, also on a slow device
- Without support, or if both ends are words such as `auto`, it jumps. Everything can still be read then
- Set on `:root`, it counts for the whole site: other things that open may now move too
- With reduced motion it opens at once

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/interpolate-size

### VVT-072: CSS `text-spacing-trim` property

**When**: `text-spacing-trim` is new or changed, for Chinese, Japanese or Korean (CJK) text, for example under `:lang(ja)`.

**Look at**:
- Brackets, commas and full stops at the start and end of a line and next to each other: no gap is too wide or too narrow, also in justified text and beside Latin letters
- The same with the fallback font. A font without the features `halt` or `chws` shows no change, and `:lang()` needs a `lang` in the HTML

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/text-spacing-trim

### VVT-073: CSS anchor positioning (`anchor-name`, `position-anchor`, `anchor()`, `position-area`)

**When**: one of these or `position-try-fallbacks` is new or changed, for example for a tooltip, dropdown or popover that Floating UI or Popper.js placed before.

**Look at**:
- It opens at its own button. In a list, all of them open at the last button if they share one `anchor-name`
- Near each edge of the screen it moves to the other side and stays visible
- It follows its button while scrolling and after a layout shift. When the button is gone, it is gone too and not in a corner of the page
- Its place is right in a right to left language, and acceptable without support

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning
