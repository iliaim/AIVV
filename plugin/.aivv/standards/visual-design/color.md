# Visual Design — Color & contrast (VD-COLOR-01..14)

Part of [.aivv/standards/visual-design/](README.md).

### VD-COLOR-01: Color tokens, not hex literals

**Severity**: POLISH
**Rationale**: `color: #3B82F6` in component code defeats theming. Hex literals at consumption sites prevent dark-mode, brand-recolor, and accessibility-mode swaps without a refactor.
**Source**: Material Design 3 color-system — https://m3.material.io/styles/color/system/overview

**The rule**: color values come from design tokens (CSS custom properties, theme objects, Tailwind theme keys). Hex / rgb / hsl literals appear only in token-definition sites.

**Code patterns to flag**:
- `style={{ color: '#3B82F6' }}` inline literal in components
- Tailwind arbitrary `text-[#3B82F6]` when a theme color exists
- SCSS `$brand-blue: #3B82F6;` used inline (works for SCSS theming but flag for CSS-custom-property migration)

**Correct pattern**: `className="text-primary"` or `style={{ color: 'var(--color-primary)' }}`.

**Quick-fix hint**: grep for hex literals in `.tsx` / `.jsx` / `.vue` / component CSS.

---

### VD-COLOR-02: Semantic color naming at consumption

**Severity**: POLISH
**Rationale**: `text-red-600` couples a component to the literal hue. Semantic names (`text-error`, `text-danger`, `text-destructive`) survive brand recolor and dark-mode swaps. Refactoring UI: name colors by *role*, not appearance.
**Source**: Refactoring UI Ch.6 color — https://www.refactoringui.com/

**The rule**: at consumption sites, prefer semantic role tokens (`error`, `success`, `warning`, `info`, `primary`, `secondary`, `surface`, `on-surface`) over palette tokens (`red-600`, `blue-500`).

**Code patterns to flag**:
- `text-red-600` for error messages (couples error to specific red)
- `bg-green-500` for success states
- `border-yellow-400` for warning states

**Correct pattern**: `text-error`, `bg-success`, `border-warning` — palette layer hides behind role layer.

**Quick-fix hint**: scan for palette names (color + numeric) in component code; replace with role tokens.

---

### VD-COLOR-03: Opacity as state signal

**Severity**: POLISH
**Rationale**: A disabled state shown only by opacity is hard to read and picks up whatever is behind it. WCAG sets no contrast minimum for disabled controls, so this is readability, not compliance.
**Source**: https://m3.material.io/foundations/interaction/states/applying-states (a disabled state is shown by other colors)

**The rule**: disabled / inactive / loading state uses dedicated state tokens (`color-disabled`, `bg-disabled`) — not `opacity` reduction on the active state.

**Code patterns to flag**:
- `<button className={disabled ? 'opacity-50' : ''}>` for disabled
- `disabled:opacity-50` Tailwind variant on interactive elements
- `opacity-60` on inactive nav items

**Correct pattern**: `<button className="text-on-primary disabled:text-on-disabled disabled:bg-disabled">`.

**Quick-fix hint**: grep `opacity-` and `:opacity` variants on interactive components.

---

### VD-COLOR-04: Color-only state signaling (see A11Y-032)

Same rule as [A11Y-032](../accessibility/color-motion.md); use and cite that one.

---

### VD-COLOR-05: Dark-mode token coverage

**Severity**: MINOR
**Rationale**: A surface that looks fine in light mode but breaks in dark mode (white text on white bg, low-contrast hover states) is a common failure mode of "we added dark mode later." Token-based color systems prevent this — every color used in light mode must have a dark counterpart.
**Source**: Material Design 3 color-system — https://m3.material.io/styles/color/system/overview

**The rule**: if the project supports dark mode, every color token used has both light- and dark-mode value definitions. Hardcoded white / black in component code breaks dark mode, unless a `dark:` partner or a `prefers-color-scheme` rule replaces it.

**Code patterns to flag**:
- `bg-white`, `text-black` or `border-gray-200` without a `dark:` partner, in a project with dark mode
- `dark:` variants applied unevenly (some components themed, others not)

**Correct pattern**: `bg-surface text-on-surface border-default` — single token works in both modes.

**Quick-fix hint**: grep `bg-white`, `bg-black`, `text-black` in components, and look for the `dark:` partner.

**See also**: **VVT-057** (`visual-verification-triggers/css-styling.md`) — runtime-verification trigger when code adds or changes the `color-scheme` CSS property or `<meta name="color-scheme">` tag; this rule defines the *design-token coverage policy*, VVT-057 flags when UA-chrome (form controls, scrollbars, spellcheck) coverage needs runtime check. **VVT-058** (same file) — runtime-verification trigger when code uses the `light-dark()` CSS color function; `light-dark()` is one of the canonical implementation paths for the dark-mode token-coverage policy defined here.

---

### VD-COLOR-06: Hardcoded brand colors

**Severity**: POLISH
**Rationale**: Brand colors at literal hex prevent brand swaps (rebrand, white-label, multi-tenant theming). Brand-specific tokens (`--brand-primary`) absorb the literal.
**Source**: Refactoring UI Ch.6 color — https://www.refactoringui.com/

**The rule**: brand-specific colors are tokenized at the theme layer; component code uses `--brand-*` references.

**Code patterns to flag**:
- Hero-section CSS with `background: #FF6B35` (brand orange literal)
- Logo SVG with hardcoded fill (acceptable if logo IS the brand mark; flag if used as background)

**Correct pattern**: `background: var(--brand-primary);` + token defined at theme root.

**Quick-fix hint**: identify brand colors; verify they're tokenized.

---

### VD-COLOR-07: Gradient stop choice

**Severity**: POLISH
**Rationale**: Two-stop gradients between distant hues produce "muddy" intermediate colors (e.g., red→green muddles through brown). Stops in HCL or LCH color space, or multi-stop gradients through neutral, avoid the muddy midpoint.
**Source**: W3C CSS Color 4 — https://www.w3.org/TR/css-color-4/

**The rule**: multi-stop gradients between distinct hues use intermediate stops or LCH/Oklch interpolation to avoid muddy midpoints.

**Code patterns to flag**:
- `linear-gradient(red, green)` (muddy through brown)
- `linear-gradient(#FF6B35, #34D399)` (warm-cool transition through gray)
- 2-stop gradients spanning > 60° hue rotation

**Correct pattern**: 3+ stops, OR `linear-gradient(in oklch, red, green)` for perceptually-uniform interpolation.

**Quick-fix hint**: `linear-gradient(` calls with 2 distant-hue stops — preview the midpoint.

**See also**: **VVT-068** (`visual-verification-triggers/css-styling.md`) — runtime-verification trigger when code adds or modifies `oklch()` / `oklab()` color declarations; gradient stops using `in oklch` color-interpolation-method produce visibly different midpoints than `in srgb` or `in hsl` — VVT-068 flags the runtime verification of gradient interpolation output when the recommended `in oklch` form is adopted per this rule.

---

### VD-COLOR-08: Modern CSS color syntax

**Severity**: POLISH
**Rationale**: Modern CSS color functions (`color-mix()`, `lab()`, `oklch()`, `color()` with `display-p3`) are widely supported and produce better perceptual color manipulation than `rgb()` arithmetic.
**Source**: MDN CSS color — https://developer.mozilla.org/en-US/docs/Web/CSS/color_value

**The rule**: for color mixing / lightening / darkening, prefer `color-mix()` over hardcoded arithmetic where supported. A translucent overlay keeps its alpha (`rgb(0 0 0 / 5%)`): the mix of two opaque colors is opaque.

**Code patterns to flag**:
- `darken($brand, 10%)` SCSS function calls (works but pre-modern)
- Manual hue shifts via decimal HSL arithmetic

**Correct pattern**: `color-mix(in oklch, var(--surface) 90%, black 10%)` for "10% darker surface."

**Quick-fix hint**: lighten/darken manual math.

**See also**: **VVT-068** (`visual-verification-triggers/css-styling.md`) — runtime-verification trigger when code adds or modifies `oklch()` / `oklab()` declarations or `color-mix(in oklch, ...)` calls; this rule defines the design-system policy preferring modern color syntax, VVT-068 flags the runtime verification of rendered output (gamut mapping on sRGB displays, hue-angle differences from HSL, fallback declaration order in older browsers).

---

### VD-COLOR-09: Color contrast at token level

**Severity**: MINOR
**Rationale**: Background + foreground token pairs must meet 4.5:1 contrast for normal text, 3:1 for large text (WCAG 1.4.3 SC AA). Checking each pair once in the design system is cheaper than checking each place where it is used. How to measure the contrast on the page: `runtime-visual.md`.
**Source**: WCAG 1.4.3 — https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html

**The rule**: token pairs documented for use together (`--bg-surface` + `--text-on-surface`) have documented contrast ratios. A pair is measured before components use it.

**Code patterns to flag**:
- New token pair introduced without contrast-pair documentation
- Theme override that swaps one token of a pair without re-validating
- Custom color combinations in component code (`text-gray-400` on `bg-white` = about 2.5:1, fails 4.5)

**Correct pattern**: design-system docs list contrast ratios for token pairs; new pairs validated before merge.

**Quick-fix hint**: new color token introductions; new theme variants.

**See also**: **VVT-068** (`visual-verification-triggers/css-styling.md`) — runtime-verification trigger when code adopts `oklch()` / `oklab()` for token pairs; perceptual-uniformity is NOT the same as WCAG contrast (WCAG uses relative luminance, not Oklab L*), so token-pair contrast validation under this policy must still measure WCAG ratios on the rendered output — VVT-068 names this gotcha explicitly.

---

### VD-COLOR-10: Hover/focus state contrast

**Severity**: POLISH
**Rationale**: Hover state often loses contrast (lightened text on lightened background). Focus rings that pick a color barely-distinct-from-content fail to communicate focus.
**Source**: WCAG 1.4.11 — https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html (a hover effect must not cost the control its contrast)

**The rule**: hover and focus state tokens preserve contrast against the surface; focus rings choose high-contrast colors against both background and adjacent content.

**Code patterns to flag**:
- `:hover { color: var(--text-muted); }` (lower contrast than default — backwards)
- `:focus { outline: 1px solid #DDD; }` (low contrast against any light bg)

**Correct pattern**: hover state slightly increases contrast OR adds an underline / background; focus ring is 2-3px with a high-contrast color.

**Quick-fix hint**: review interactive-state CSS for contrast preservation.

---

### VD-COLOR-11: Color-coding in data viz

**Severity**: MINOR
**Rationale**: About 8% of men and 0.5% of women have a color-vision deficiency. A rainbow palette also shows steps that are not in the data.
**Source**: https://www.colourblindawareness.org/colour-blindness/ (how many people); https://matplotlib.org/stable/users/explain/colors/colormaps.html (perceptually uniform palettes)

**The rule**: categories get colors that people with a color-vision deficiency can tell apart, and sequential data a perceptually uniform palette (Viridis, Cividis). For series that differ in nothing but color cite A11Y-032.

**Code patterns to flag**:
- Default category colors of a chart library that are hard to tell apart, with no override
- Rainbow palette (red→green) for sequential data

**Correct pattern**: distinct hues with labels next to the lines or bars; sequential: Viridis family.

---

### VD-COLOR-12: Color as decoration vs signal

**Severity**: POLISH
**Rationale**: Saturating every UI element with brand color overloads the visual hierarchy — "if everything is highlighted, nothing is." Refactoring UI: most UI surface is grayscale; color is reserved for emphasis, CTAs, status.
**Source**: Refactoring UI Ch.6 color — https://www.refactoringui.com/

**The rule**: most surface (cards, panels, background, body text) is grayscale or near-neutral; brand color reserved for primary CTAs, active states, and signaling.

**Code patterns to flag**:
- Cards with brand-color borders + brand-color headings + brand-color body links (all-brand surface)
- Background gradient using brand colors on every section

**Correct pattern**: grayscale surfaces; primary brand color on primary CTA + active nav item; accent on hover.

**Quick-fix hint**: count brand-color references per surface; if > 3 per card, hierarchy is flat.

---

### VD-COLOR-13: Theme override surface

**Severity**: POLISH
**Rationale**: Components hardcoded with theme-specific colors (light-only) cannot be reused inside a dark-mode override container. CSS custom properties cascade and provide per-subtree theming; hardcoded colors do not.
**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascading_variables/Using_CSS_custom_properties (they inherit their value from the parent)

**The rule**: components rely on CSS custom properties for color so a theme override at any ancestor swaps the palette automatically.

**Code patterns to flag**:
- Component CSS using SCSS variables for color (compiled at build, not runtime-swappable)
- React component reading theme from JS prop only (no CSS-var fallback)
- Hardcoded `color: white` inside a card component (breaks when the card stands on a light background)

**Correct pattern**: `.card { color: var(--text-on-surface); }` — cascades from theme root.

**Quick-fix hint**: SCSS color variables in component partials — candidates for migration to CSS custom properties.

---

### VD-COLOR-14: Focus ring color contrast against multiple backgrounds

**Severity**: POLISH
**Rationale**: A focus ring chosen for one background (white card) may be invisible on another (dark card). Single focus-ring color across the app misses this. Either use two-tone rings (outer dark + inner light) or theme the ring with a CSS variable that flips with surface.
**Source**: web.dev focus-rings — https://web.dev/learn/accessibility/focus

**The rule**: focus rings are visible on every surface they appear on. Use ring shadows that compose (outer + inner) or theme-aware ring color tokens.

**Code patterns to flag**:
- `outline: 2px solid blue;` global focus style (invisible on blue surfaces)
- Focus rings using only `outline` without `outline-offset` (can be obscured by adjacent elements)

**Correct pattern**: `:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; box-shadow: 0 0 0 4px var(--focus-ring-halo); }`.

**Quick-fix hint**: global focus styles — verify visibility across multiple surface colors.

**See also**: **VVT-063** (`visual-verification-triggers/state-interaction.md`) — runtime-verification trigger when code adds or modifies `:focus-visible` rules; this rule defines the design-token policy for theme-aware focus-ring color, VVT-063 flags when code changes warrant runtime check (per-surface contrast verification, UA heuristic behavior).
