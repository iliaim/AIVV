# Accessibility — Color, meaning, and motion

Part of [.aivv/standards/accessibility/](README.md) (A11Y-032..035, A11Y-070..071).

### A11Y-032: Do not convey information by color alone

**Severity**: MAJOR
**WCAG**: 1.4.1 Level A
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html

**The rule**: Any information signaled by color (required fields, errors, success, link state, chart series) must also be conveyed by text, icon, pattern, or underline.

**Code patterns to flag**:
- Error state rendered only as `color: red` on input text with no visible icon or text
- Chart legend that distinguishes series by color only (no label, no pattern, no marker shape in markup)
- Links in body text styled `text-decoration: none` with color as the sole differentiator from surrounding text (passes if link and text differ by 3:1 and another cue appears on hover and focus: technique G183)
- Required field shown purely by red border
- Status dots or kinds of messages (information, warning, error) that differ only in color

**Correct pattern**:
```jsx
<label htmlFor="email">
  Email <span aria-hidden="true">*</span>
</label>
<input id="email" type="email" autoComplete="email" required aria-invalid={hasError} aria-describedby={hasError ? "email-err" : undefined} />
{hasError && <p id="email-err"><Icon name="warning" aria-hidden="true" /> Enter a valid email.</p>}
```

**Quick-fix hint**: Pair color with a visible icon, text, pattern or underline so the signal survives in grayscale or for colorblind users. ARIA helps screen-reader users but does not meet 1.4.1.

---

### A11Y-033: Respect `prefers-reduced-motion`

**Severity**: MAJOR
**WCAG**: 2.3.3 Level AAA, for motion that an interaction starts. The wider scope below and the MAJOR severity rest on COGA, not on WCAG.
**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion, https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
**COGA**: O5 (Help users focus) + O8 (Support adaptation and personalization) — https://www.w3.org/TR/coga-usable/

**The rule**: When the user asks for reduced motion, remove or shorten entrance animations, parallax, auto-scrolling carousels and any other movement that is not essential. The preference is available as a CSS media query and through `window.matchMedia()`. Fades and color changes are not motion.

**Code patterns to flag**:
- Large-movement animations, parallax, and sliders or background videos that start by themselves, with no check of `prefers-reduced-motion`. A block for `no-preference` is as good as one for `reduce`
- JS animation (GSAP, Framer Motion, React Spring, Lottie autoplay) with no guard, neither in the component (`useReducedMotion()`, `window.matchMedia('(prefers-reduced-motion: reduce)')`) nor for the whole app (`<MotionConfig reducedMotion="user">`, `gsap.matchMedia()`): look there before you report a component

**Correct pattern**:
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important; /* or an endless animation stops halfway */
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

```jsx
import { useReducedMotion, motion } from "framer-motion";
const prefersReducedMotion = useReducedMotion();
<motion.div animate={{ x: 100 }} transition={{ duration: prefersReducedMotion ? 0 : 0.3 }} />
```

**Quick-fix hint**: Add a global `prefers-reduced-motion` media query that disables or shortens non-essential motion, and gate JS animations behind the same preference.

**See also**: runtime checks for code that touches motion: **VVT-054** (`@media (prefers-reduced-motion: …)` blocks), **VVT-065** (scroll-snap), **VVT-069** (scroll-driven animations), **VVT-071** (`interpolate-size`). **COMP-WCAG-AAA-06** (`compliance/wcag-aaa.md`, "No flashing more than 3 times per second regardless of brightness/size") — the flash limit applies whatever the user prefers.

---

### A11Y-034: Do not disable viewport zoom

**Severity**: MAJOR
**WCAG**: 1.4.4 Level AA
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/resize-text.html

**The rule**: The viewport meta tag must not prevent users from zooming.

**Code patterns to flag**:
- `<meta name="viewport" content="... user-scalable=no">`
- `<meta name="viewport" content="... maximum-scale=1">` (or any value < 2)
- `<meta name="viewport" content="... minimum-scale=1, maximum-scale=1">`

**Correct pattern**:
```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

**Quick-fix hint**: Drop `user-scalable=no` and `maximum-scale`; keep only `width=device-width, initial-scale=1`.

---

### A11Y-035: Error notifications must not auto-dismiss

**Severity**: MAJOR
**WCAG**: 2.2.1 Level A (Timing Adjustable)
**Source**: https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html

**The rule**: An error shown only in a toast/snackbar must stay until the user dismisses it, or also be available elsewhere (inline text, a notification list). SC 2.2.1 accepts a message that disappears only if the user has another way to get the same information; users with cognitive disabilities, slow readers, or screen-reader users may not process it in time. Success/informational toasts may auto-dismiss (minimum 5s per UX-013). Use `role="alert"` on its own: it already implies `aria-live="assertive"`.

**Code patterns to flag**:
- Toast with `variant="destructive"` (or equivalent error styling) using a finite `duration` or `setTimeout`, when the error is shown nowhere else
- Error toast relying on color alone (red background) without an icon or text indicator

**Correct pattern**:
```jsx
toast({ title: "Save failed", description: "...", variant: "destructive", duration: Infinity });
// Container: <div role="alert">
```

**Quick-fix hint**: Set `duration: Infinity` (or equivalent no-auto-dismiss) for error/destructive toasts. Use `role="alert"` and include a visible error icon alongside the text.

**See also**: **COMP-WCAG-AAA-12** (`compliance/wcag-aaa.md`, "Error prevention for all submissions (reversible / checked / confirmed)") — A11Y-035 ensures errors stay visible long enough to process (WCAG 2.2.1 Timing Adjustable A); COMP-WCAG-AAA-12's "Checked" mechanism (validate + give correction opportunity) is satisfied by the persistent error display A11Y-035 enables — the two rules are complementary on the error-handling axis.

---

### A11Y-070: Respect `prefers-reduced-motion` for animations (see A11Y-033)

Same rule as [A11Y-033](color-motion.md); use and cite that one.

---

### A11Y-071: Respect `prefers-color-scheme` for theme

**Severity**: MINOR
**WCAG**: 1.4.6 Contrast (Enhanced) Level AAA (informational), 1.4.8 Visual Presentation Level AAA
**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-color-scheme
**COGA**: O8 (Support adaptation and personalization)

**The rule**: When a site offers a dark or light theme, the OS-level user preference (`prefers-color-scheme: dark` / `light`) should be the default theme on first visit. Subsequent user overrides via in-app theme toggle persist (localStorage), but the initial state should match user pref.

**Code patterns to flag**:
- Theme toggle that ALWAYS defaults to light on first load, ignoring OS pref
- CSS variables that hard-code light theme with no `@media (prefers-color-scheme: dark)` override
- Image / illustration assets that don't have a dark-mode variant when the app offers dark mode
- `color-scheme` CSS property not set on `<html>` / `<body>` (UA-rendered form controls then stay light even in app's dark theme)

**Correct pattern**:
```css
:root {
  color-scheme: light dark;       /* follows the system, form fields included */
  --bg: light-dark(white, #0b0d10);
  --fg: light-dark(black, #e5e7eb);
}

/* What the user chose on the site wins over the system. */
[data-theme="light"] { color-scheme: light; }
[data-theme="dark"] { color-scheme: dark; }
```

```html
<!-- In <head>, before the first paint. The server does not know the choice. -->
<script>
  const theme = localStorage.getItem("theme");
  if (theme) document.documentElement.dataset.theme = theme;
</script>
```

**Quick-fix hint**: `color-scheme: light dark` on the root and `light-dark()` for the colors: then the first visit follows the system without any script.

**See also**: VVT-057 and VVT-058 (`visual-verification-triggers/css-styling.md`): what to check in the browser after a change to `color-scheme` or `light-dark()`. `light-dark()` needs `color-scheme`.
