# Accessibility — Images & media

Part of [.aivv/standards/accessibility/](README.md) (A11Y-020..023).

### A11Y-020: Every `<img>` must have an `alt` attribute

**Severity**: MAJOR. CRITICAL when the task needs what the image shows and no text says it; MINOR when the image only decorates
**WCAG**: 1.1.1 Level A
**Source**: https://www.w3.org/WAI/tutorials/images/

**The rule**: Every `<img>` must carry `alt`. Informative images get a descriptive value; purely decorative images get `alt=""` (present, empty).

**Code patterns to flag**:
- `<img>` with no `alt` attribute at all
- `alt` containing the filename (e.g., `alt="hero_v2_final.png"`)
- `alt="image"` / `alt="photo"` / `alt="icon"` (generic, non-informative)
- `alt` that repeats the visible caption, or `alt` text on pure decoration such as a divider (should be `alt=""`) — MINOR: more to listen to, but nothing is lost

**Correct pattern**:
```jsx
<img src="/chart.png" alt="Revenue rose 18% from Q1 to Q2." />
<img src="/divider.svg" alt="" />           {/* decorative */}
```

**Quick-fix hint**: Add meaningful `alt` for informative images; `alt=""` for decoration. Never omit the attribute.

---

### A11Y-021: Inline SVG needs accessible naming or hiding

**Severity**: MAJOR when the image says something; MINOR when it only decorates
**WCAG**: 1.1.1 Level A, 4.1.2 Level A
**Source**: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/img_role

**The rule**: Inline `<svg>` that conveys meaning needs `role="img"` plus an accessible name (`<title>` referenced by `aria-labelledby`, or `aria-label`). Decorative SVGs need `aria-hidden="true"` (and often `focusable="false"`).

**Code patterns to flag**:
- Informative inline `<svg>` with no `<title>`, no `aria-label`, no `aria-labelledby`. If it is all that a button or link holds, cite A11Y-009
- Decorative inline `<svg>` with no `aria-hidden="true"`: a screen reader may say "image". Check the icon library first: lucide-react and Heroicons set it themselves
- `<title>` that is not the first child of its `<svg>` parent (POLISH)
- Interactive SVG missing `tabindex="0"` when intended to be focusable

**Correct pattern**:
```html
<svg role="img" aria-labelledby="chartTitle" viewBox="…">
  <title id="chartTitle">Revenue by quarter</title>
  …
</svg>

<button type="button" aria-label="Close">
  <svg aria-hidden="true" focusable="false" viewBox="…"><path …/></svg>
</button>
```

**Quick-fix hint**: Decide informative vs decorative; add `role="img"` + `<title>`, or `aria-hidden="true"`.

---

### A11Y-022: `<video>` and `<audio>` must not autoplay with sound (see A11Y-068)

Same rule as [A11Y-068](interactive-elements.md); use and cite that one.

---

### A11Y-023: Video needs a captions `<track>`

**Severity**: MAJOR
**WCAG**: 1.2.2 Level A
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/captions-prerecorded.html

**The rule**: Pre-recorded `<video>` with audio must have captions: speech and the sounds needed to understand it. In HTML that is a `<track kind="captions">`; a `subtitles` track counts only if it also carries those sounds. Captions burned into the picture or supplied by the player or stream count too. A video that only repeats text already on the page, and says so, needs none.

**Code patterns to flag**:
- `<video>` with speech or other needed sound and no captions from any of these sources
- `<track>` with a `src` that does not resolve (404) — code review can catch by pointing at non-existent path
- Missing `srclang` or `label` on `<track>` (POLISH)

**Correct pattern**:
```html
<video controls>
  <source src="/intro.mp4" type="video/mp4">
  <track kind="captions" src="/intro.en.vtt" srclang="en" label="English" default>
</video>
```

**Quick-fix hint**: Add a `<track kind="captions">` pointing at a VTT captions file.
