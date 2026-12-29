# Phones and Screen Sizes (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-023: Viewport meta or document-level scaling change

**When**: `<meta name="viewport">` changed, for example `user-scalable`, `initial-scale` or `maximum-scale`.

**Look at**:
- Pinch zoom works on an Android phone. An iPhone zooms whatever the page says
- At a width of 320 px there is no horizontal scroll, and the text can be read

### VVT-024: Touch-target sizing or hit-area change

**When**: `padding`, `min-width`, `min-height`, `hitSlop` or Tailwind `p-*`, `h-*`, `w-*` or `size-*` changed on something people tap.

**Look at**:
- Its size on the page is at least 24 × 24 CSS px, or it has enough space around it (A11Y-040)
- A finger hits the right one of two neighbors

### VVT-025: Orientation- or hover-capability-specific code

**When**: `@media` with `orientation`, `hover` or `pointer`, or the same in `matchMedia`, is new or changed.

**Look at**:
- On a touch screen, a tap reaches everything that hover shows, and on a keyboard the focus does
- Upright and sideways (portrait and landscape), nothing is missing or cut off

### VVT-065: CSS scroll-snap (`scroll-snap-type`, `scroll-snap-align`) additions or changes

**When**: one of these, `scroll-snap-stop`, `scroll-margin` or `scroll-padding` is new or changed, for example in a carousel or gallery.

**Look at**:
- A flick with the finger on a real iPhone and Android phone, a mouse wheel, a trackpad, arrow keys and Page Down all stop at a good place
- With `mandatory`, everything can be read to its end on a small screen: a long part between two snap points can become impossible to reach
- With reduced motion, nothing slides on by itself after one lets go

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/scroll-snap-type
