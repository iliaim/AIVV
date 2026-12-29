# Runtime-visual standards — axe-core, computed contrast, screenshot diff

Part of [.aivv/standards/](README.md). RTV-* rule namespace. Opt-in via `/aivv --runtime` or explicit runtime-evidence emit/ingest flags. B3 runtime-visual review extends the `visual` lens with rendered-output verification that static review structurally cannot perform by using generated Playwright probe scaffolds plus user-run JSON ingest by default. Host browser-driver adapters may provide read-only enrichment when explicitly supported.

**Hard scope boundary per runtime-visual opt-in path §Three-Tier scope extension:** default runtime-visual is scaffold generation plus artifact ingestion. Form submission, button clicks through app workflows, state mutations, migrations, dependency installs, and silent baseline blessing are OUT-of-scope. The `--runtime` flag does NOT enable behavioral testing.

**Driver:** B3 inside `/aivv` uses its preflighted `AIVV_ROOT` for `"$AIVV_ROOT/tools/runtime-evidence.mjs"` to emit Playwright spec scaffolds and `manifest.json` into `<target>/.aivv/runtime-probes/<review-id>/` and to ingest user-run Playwright JSON. Playwright MCP (`mcp__playwright__browser_*`) or DevTools MCP may be used only as explicit host adapters. When no adapter or runtime results are available, static-review baseline still functions; RTV-* findings remain evidence-limited until artifacts are supplied.

**Severity discipline:** RTV-AXE-* default MAJOR (axe-core rules cover WCAG-conformance defects rendered review can detect). RTV-CONTRAST-* default MAJOR when violating WCAG AA (1.4.3); MINOR when violating only AAA (1.4.6). RTV-DIFF-*: the change you see in the screenshots decides the severity (RTV-DIFF-05).

---

## RTV-AXE-* — axe-core driven runtime checks

### RTV-AXE-01: Run axe-core against the rendered DOM with every WCAG A and AA tag

**Severity**: MAJOR
**Authority**: Deque Systems axe-core; WCAG 2.2 AA conformance
**Source**: https://github.com/dequelabs/axe-core/blob/develop/doc/API.md

**The rule**: Run axe-core with `{ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }`. Add `wcag2aaa` when the project declares AAA conformance. Tags are not cumulative: `wcag2aa` does not include the rules added for WCAG 2.1 or 2.2, and `target-size` runs only when `wcag22aa` is listed. `axe.run()` with no options is also fine, but it skips `target-size` as well as the experimental and AAA rules.

**Code patterns to flag**:
- A tag list without the `wcag21*` and `wcag22aa` tags
- Custom rule additions without project-declared rationale + Source: cite
- `axe.run(context, { rules: { ... } })` disabling specific rules without inline justification

**See also**: A11Y-001..074 (static A11Y baseline — runtime-visual extends, does not replace); COMP-WCAG-AAA-01..15 (AAA scope when project-declared).

---

### RTV-AXE-02: Axe-core violations of `serious` or `critical` impact map to MAJOR or CRITICAL severity

**Severity**: MAJOR
**Authority**: Deque axe-core impact levels
**Source**: https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md — axe-core's per-rule impact field documents Deque's classification (minor / moderate / serious / critical)

**The rule**: Map axe-core impact levels to AIVV finding severities deterministically: `critical` → CRITICAL, `serious` → MAJOR, `moderate` → MINOR, `minor` → POLISH. Reviewer prose MUST cite axe-core's `impact` field in the `grounded_by` field (e.g., `{runtime: 'axe-core', rule_id: 'color-contrast', impact: 'serious'}`) so the severity assignment is auditable. Custom impact-overrides require inline justification cite. This mapping decides the severity of an axe result; the Severity lines of RTV-AXE-03 to -10 apply only when there is no axe data.

**Code patterns to flag**:
- Findings from axe-core surfaced without `impact` field grounding
- Severity classification inconsistent with axe-core's published impact

**See also**: AIVV `.aivv/schemas/finding.json` severity enum; AIVV reviewer methodology Phase 3 severity-mapping rules.

---

### RTV-AXE-03: `color-contrast` rule violations must cite computed ratio + WCAG SC

**Severity**: MAJOR
**Authority**: WCAG 2.1 Success Criterion 1.4.3; axe-core `color-contrast` rule
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html — WCAG 1.4.3 normative thresholds (4.5:1 normal, 3:1 large); https://dequeuniversity.com/rules/axe/4.9/color-contrast — axe-core rule documentation

**The rule**: When axe-core reports a `color-contrast` violation, the finding MUST include: (a) the computed contrast ratio (e.g., `3.2:1`), (b) the WCAG threshold being violated (`4.5:1` for normal text or `3:1` for large text), (c) the foreground + background CSS color values measured. axe-core provides this in the violation's `nodes[].any[].data` field; surface it in the finding's `evidence` block. Do NOT cite "color-contrast violation" without the specific ratio + threshold pair.

**Code patterns to flag**:
- Surfacing axe-core color-contrast violations without computed-ratio + WCAG-threshold pair
- Citing WCAG SC without verifying the specific ratio violation (e.g., normal-text vs large-text threshold)

**See also**: COMP-WCAG-AAA-01 (Contrast Enhanced 7:1); RTV-CONTRAST-01..03 (manual computed-contrast checks for cases axe-core misses).

---

### RTV-AXE-04: A `tabindex` violation needs a keyboard walk to confirm the focus order

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 2.4.3 (Focus Order); axe-core `tabindex` rule
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/focus-order.html — WCAG 2.4.3

**The rule**: axe-core's `tabindex` rule finds positive `tabindex` values. It does not check the focus order itself. With runtime evidence, press `Tab` through the rendered page and compare the order of `document.activeElement` with the visual reading order.

**Code patterns to flag**:
- Static `tabindex > 0` (axe-core flags; finding stands on static alone)
- Static-clean tabindex BUT runtime keyboard-traversal reveals visually-unexpected focus jumps (custom widgets with `aria-activedescendant` virtual focus + a stale `tabindex="0"`)

**See also**: A11Y-018 (Do not use positive tabindex values); A11Y-017 (Custom controls built from `<div>`/`<span>` must wire keyboard support).

---

### RTV-AXE-05: Compare ARIA states with the screen; axe-core cannot see a stale one

**Severity**: MAJOR
**Authority**: WAI-ARIA 1.2 specification; axe-core `aria-*` rule family
**Source**: https://www.w3.org/TR/wai-aria-1.2/ — ARIA 1.2 normative spec

**The rule**: axe-core checks that ARIA values are valid, not that they are true. To catch a stale state, operate the control and compare the attribute with what is on screen.

**Code patterns to flag**:
- ARIA states (`aria-expanded`, `aria-pressed`, `aria-checked`) declared but not bound to component state
- `aria-labelledby` or `aria-describedby` whose target does not exist in the rendered page

**See also**: A11Y-045..060 (static ARIA baseline); COMP-APG-01..15 (full APG widget conformance).

---

### RTV-AXE-06: `region`, `landmark-one-main`, and structural-landmark rules require rendered-DOM verification

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 1.3.1 (Info and Relationships); axe-core `region` + `landmark-one-main` rules
**Source**: https://dequeuniversity.com/rules/axe/4.9/region

**The rule**: Landmarks (`<main>`, `<nav>`, `<aside>`, `<header>`, `<footer>`) at the source level (A11Y-004 use landmark elements for page regions) may be correctly declared but lose their semantic role at runtime if framework rendering wraps them in non-landmark containers, applies ARIA-hidden, or generates duplicates. axe-core's `region` + `landmark-one-main` rules walk the rendered tree to verify post-render landmark structure.

**Code patterns to flag**:
- Multiple `<main>` elements rendered (one per route in SPA mis-config)
- Landmark elements with `role="presentation"` or `aria-hidden="true"` accidentally applied
- Content outside any landmark region after framework hydration

**See also**: A11Y-004 (Use landmark elements for page regions); A11Y-005 (Provide a skip link to bypass repeated navigation).

---

### RTV-AXE-07: Form-label association rules require rendered-form runtime walk

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 3.3.2 (Labels or Instructions), 1.3.1 (Info and Relationships); axe-core `label` + `form-field-multiple-labels` rules
**Source**: https://dequeuniversity.com/rules/axe/4.9/label

**The rule**: Static review verifies `<label for="X">` source patterns (A11Y-009 + UX-001..005). Runtime axe-core verifies the rendered DOM's actual label-control association: `<label>` referencing nonexistent `id`, dynamically-generated `id` collisions, framework-injected wrapper breaking the `for` reference, multiple labels associating with the same control. The runtime check catches framework-hydration defects static review structurally cannot detect.

**Code patterns to flag**:
- Dynamic `id` generation that produces collisions (several React roots on one page that use `useId()` without their own `identifierPrefix`)
- `<label>` with `htmlFor` pointing at id resolved at runtime to nonexistent target
- Form controls with multiple associated labels (one explicit `<label for>`, one implicit `<label>` wrap)

**See also**: A11Y-009 (form-control programmatic labels); UX-001..005 (form UX baseline).

---

### RTV-AXE-08: Compare each rendered image with its alt text; axe-core finds only a missing `alt`

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 1.1.1 (Non-text Content); axe-core `image-alt` rule
**Source**: https://dequeuniversity.com/rules/axe/4.9/image-alt

**The rule**: axe-core reports a missing `alt`. It cannot tell that `alt=""` hides a meaningful image or that the text describes another image. Compare the rendered image with its alt text, most of all in carousels, galleries and content from a CMS.

**Code patterns to flag**:
- `<img alt={data.altText}>` where `data.altText` can be `undefined` or empty for non-decorative images
- Image components that fall back to filename-as-alt without user-meaningful description
- `alt=""` (decorative) on images that have meaningful content

**See also**: A11Y-020 (Every `<img>` must have an `alt` attribute); A11Y-021 (Inline SVG needs accessible naming or hiding).

---

### RTV-AXE-09: `link-name` runtime check catches empty-link defects at render-time

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 2.4.4 (Link Purpose), 4.1.2 (Name, Role, Value); axe-core `link-name` rule
**Source**: https://dequeuniversity.com/rules/axe/4.9/link-name

**The rule**: Static review can verify `<a>` with text content; runtime catches `<a href="...">` rendered with empty/whitespace-only text (icon-only links without `aria-label`, framework-conditional rendering producing empty link content, image-link with missing `alt`). axe-core's `link-name` rule walks the rendered DOM and reports links with no accessible name.

**Code patterns to flag**:
- Icon-only `<a>` without `aria-label` (e.g., `<a href="..."><svg>...</svg></a>`)
- Conditional rendering: `<a href="...">{label && label}</a>` where label can be falsy
- Image-link: `<a href="..."><img src="..."></a>` where `<img>` lacks `alt`

**See also**: A11Y-015 (Use the correct element — link vs button); A11Y-027 (Accessible name must include visible label text); A11Y-021 (Inline SVG accessible naming for icon-only links).

---

### RTV-AXE-10: After a language switch, compare `<html lang>` with the language shown

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 3.1.1 (Language of Page); axe-core `html-has-lang` rule
**Source**: https://dequeuniversity.com/rules/axe/4.9/html-has-lang

**The rule**: `html-has-lang` only checks that the attribute exists. After switching the language, read `document.documentElement.lang` and compare it with the language shown.

**Code patterns to flag**:
- Locale-switcher JS that updates `document.body` content but not `document.documentElement.lang`
- React/Vue i18n integration without `useEffect`/`watch` on locale change syncing `<html lang>`

**See also**: A11Y-001 (html lang presence); I18N-STR-03 (runtime lang-attribute correctness).

---

## RTV-CONTRAST-* — computed-style contrast measurement

### RTV-CONTRAST-01: Verify computed contrast for text on dynamic-color backgrounds

**Severity**: MAJOR (WCAG AA threshold violation) / MINOR (AAA-only)
**Authority**: WCAG 2.1 SC 1.4.3 (Contrast Minimum) + 1.4.6 (Contrast Enhanced)
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html

**The rule**: For text elements where the background color is determined dynamically (CSS variable + theme switching, gradient backgrounds where text overlaps multiple colors, image-overlaid text), take the text color from `getComputedStyle()` and the background from the pixels of a screenshot, not from the source CSS. axe-core's `color-contrast` rule measures solid backgrounds. For text over a gradient or an image it returns `incomplete`, which is not a pass: measure it where the contrast is lowest.

**Code patterns to flag**:
- Text on `background-image: linear-gradient(...)` that axe-core lists under `incomplete` and nobody measured
- Text on semi-transparent overlays — alpha blending changes effective contrast
- Theme-switched text where the dark/light theme bases were not both contrast-tested

**See also**: RTV-AXE-03 (axe-core color-contrast baseline); COMP-WCAG-AAA-01 (AAA 7:1 contrast enhancement); accessibility/README.md §"WCAG 1.4.3 Contrast (Minimum)" — no static A11Y rule exists for color-contrast per the runtime-deferred scope-boundary at accessibility/README.md L40; runtime path is the canonical mechanism.

---

### RTV-CONTRAST-02: Focus-indicator contrast against adjacent colors

**Severity**: MAJOR
**Authority**: WCAG 2.2 SC 1.4.11 (Non-text Contrast); 2.4.13 (Focus Appearance) when AAA is a goal
**Source**: https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html + https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html

**The rule**: A focus indicator needs 3:1. For a ring outside the control, measure against the background around the control. For a ring that overlaps the control's edge, contrast with either side is enough. axe-core has no check for this, so measure it in each theme and on each background the control appears on.

**Code patterns to flag**:
- Custom focus styles with `outline-color` checked against only one of the backgrounds it appears on
- `outline: none` replaced by a box-shadow whose contrast was not measured
- Theme-switched focus styles checked in one theme only

**See also**: A11Y-037 (Focused element must be fully visible — Enhanced); A11Y-038 (Focus indicator must meet thickness and contrast minimums).

---

### RTV-CONTRAST-03: UI component contrast for icon-only buttons + form controls

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 1.4.11 (Non-text Contrast 3:1 for UI components)
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html

**The rule**: Icons, borders and indicators need 3:1 against what is next to them only when users need them to identify the control or its state. A border is not required if text or fill identifies the control. Inactive controls are exempt. Runtime measurement extracts the actual rendered SVG fill colors / border colors against the actual component background. Static review cannot verify because SVG fill may inherit from theme variables resolved at runtime.

**Code patterns to flag**:
- SVG icons with `fill="currentColor"` where parent color resolves to insufficient contrast
- A field identified only by its border, where the `border-color` variable resolves below 3:1 in dark theme
- Toggle switches where the "off" state indicator falls below 3:1 against off-background

**See also**: VD-COLOR-04 (color-only signal anti-pattern). Note: no static A11Y rule exists for non-text contrast per accessibility/README.md L40 runtime-deferred scope boundary.

---

### RTV-CONTRAST-04: AAA-enhanced 7:1 contrast verification

**Severity**: MINOR (default) / MAJOR (when AAA conformance declared)
**Authority**: WCAG 2.1 SC 1.4.6 (Contrast Enhanced)
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/contrast-enhanced.html

**The rule**: When project declares AAA conformance target (per COMP-WCAG-AAA-01 scope), runtime contrast measurement MUST verify 7:1 for normal text + 4.5:1 for large text. Static review's static-color CSS check cannot verify rendered output; runtime measurement of computed pixel colors is the only reliable verification path.

**Code patterns to flag**:
- AAA-conformance-declared project with text-color heuristics targeting only AA threshold
- Theme switcher with light/dark variants where one variant fails AAA threshold

**See also**: COMP-WCAG-AAA-01 (Contrast Enhanced spec); RTV-CONTRAST-01 (AA computed contrast).

---

### RTV-CONTRAST-05: State-color contrast (hover, active, focus)

**Severity**: MINOR
**Authority**: WCAG 2.2 SC 1.4.3 (Contrast Minimum)
**Source**: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html + https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html

**The rule**: Text in a hovered, pressed or focused control still needs 4.5:1 (3:1 for large text). The hover or pressed effect itself does not need 3:1. Disabled controls have no contrast requirement (RTV-CONTRAST-07). Measure each state through generated probes, user-run Playwright results, or an explicitly supported host adapter.

**Code patterns to flag**:
- A hover, pressed or focus color that takes text below its minimum

**See also**: IS-* interaction-state inventory. Note: state-color contrast is runtime-deferred per accessibility/README.md; no static A11Y rule covers this surface.

---

### RTV-CONTRAST-06: Placeholder text contrast

**Severity**: MAJOR
**Authority**: WCAG 2.1 SC 1.4.3 (Contrast Minimum), which also covers placeholder text
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/contrast-minimum.html

**The rule**: Placeholder text needs 4.5:1 against the field. Chrome's default color, `#757575`, passes on white (4.61:1) but not on every gray. Custom colors such as `::placeholder { color: #ccc }` fail. Measure the computed `::placeholder` color against the background of the field.

**Code patterns to flag**:
- `::placeholder { color: ... }` rules without contrast verification
- Placeholder-as-label patterns (already flagged by UX-002) compound the contrast defect when the placeholder IS the only label

**See also**: UX-002 (placeholder-as-label antipattern). Note: placeholder contrast is runtime-deferred per accessibility/README.md L40; no static A11Y rule covers this surface.

---

### RTV-CONTRAST-07: Disabled form-control + button contrast

**Severity**: POLISH
**Authority**: WCAG 2.2 SC 1.4.3 and 1.4.11, which both exempt inactive controls
**Source**: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html + https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html

**The rule**: WCAG sets no contrast minimum for disabled controls. Report a hard-to-read one as a usability improvement, not a WCAG failure. The better fix is often to say why the control is disabled (IS-003).

**Code patterns to flag**:
- A disabled control so faint that it can be missed

**See also**: IS-003 (disabled buttons must communicate why).

---

## RTV-DIFF-* — screenshot diff / baseline-vs-current regression

### RTV-DIFF-01: Baseline screenshot capture at canonical viewport (1280×800)

**Severity**: MINOR
**Authority**: Playwright `page.screenshot()` API + AIVV runtime-visual implementation choice
**Source**: https://playwright.dev/docs/api/class-page#page-screenshot — Playwright API reference

**The rule**: When runtime evidence includes baseline screenshots, the canonical viewport is `1280×800`. Set it: Playwright's own default is `1280×720`. Baseline files are stored at `<target>/.aivv/visual-baselines/<route-slug>-<viewport>.png` when the project chooses screenshot-baseline persistence. RTV-DIFF-05 says how to judge a difference.

**Code patterns to flag**:
- Viewport-specific layout issues that pass at 1280×800 but fail at common mobile widths (375×667 iPhone SE, 390×844 iPhone 12)
- Responsive breakpoint defects requiring multi-viewport screenshot batch

**See also**: VVT-001..073 (visual-verification triggers — when static review emits ⚠ Visual verification required); RTV-DIFF-02 (multi-viewport batch).

---

### RTV-DIFF-02: Multi-viewport baseline batch (desktop + tablet + mobile)

**Severity**: MINOR
**Authority**: Playwright multi-context API; mobile-first responsive design discipline
**Source**: https://playwright.dev/docs/api/class-page#page-set-viewport-size

**The rule**: For pages with responsive design (any matching `@media` query in source CSS), runtime screenshot evidence should cover THREE canonical viewports: `1280×800` (desktop), `768×1024` (tablet portrait), `375×667` (mobile). Cross-viewport diff verifies responsive layout works correctly at each breakpoint. Critical for catching: horizontal-scroll defects, broken hamburger menus, mobile-only layout collapses.

**Code patterns to flag**:
- Pages with `@media` queries but baseline captured at only one viewport
- Mobile-first CSS without mobile-viewport baseline screenshot

**See also**: VVT-004 (breakpoint or media-query changes); RTV-DIFF-01 (canonical desktop baseline).

---

### RTV-DIFF-03: Freeze animations when you capture a screenshot

**Severity**: MINOR
**Authority**: Playwright `page.screenshot()` API
**Source**: https://playwright.dev/docs/api/class-page#page-screenshot — `animations` option

**The rule**: Capture with `page.screenshot({ animations: 'disabled' })`. It stops CSS animations, CSS transitions and Web Animations, also on pages that ignore `prefers-reduced-motion`. `expect(page).toHaveScreenshot()` does this by default. Use `page.emulateMedia({ reducedMotion: 'reduce' })` for something else: to test the page's own reduced-motion styles.

**Code patterns to flag**:
- `page.screenshot()` without `animations: 'disabled'`, so that animation timing shows up as a difference
- Reduced-motion emulation used to freeze the page

**See also**: A11Y-033 (respect `prefers-reduced-motion`); VVT-006 (animation/transition changes).

---

### RTV-DIFF-04: Wait for the content before you capture a screenshot

**Severity**: MINOR
**Authority**: Playwright `page.waitForLoadState()` API
**Source**: https://playwright.dev/docs/api/class-page#page-wait-for-load-state

**The rule**: Before a capture, wait for the content you check, for example `await expect(page.getByRole('main')).toBeVisible()`. Do not wait for `networkidle`: Playwright discourages it, and a page that polls never gets there. `page.screenshot()` itself waits for fonts that are still loading.

**Code patterns to flag**:
- `page.waitForLoadState('networkidle')`, or a fixed `waitForTimeout`, before a capture
- A capture that shows a skeleton or spinner instead of the content under review

**See also**: VD-TYPE-06 (FOIT timeout); RTV-DIFF-03 (animation freeze).

---

### RTV-DIFF-05: Judge a screenshot difference by what changed, not by its percentage

**Severity**: that of the defect you see (an expected change is not a finding)
**Authority**: AIVV runtime-visual implementation choice
**Source**: https://playwright.dev/docs/test-snapshots — screenshots differ between operating systems, browser versions and hardware, so compare only captures from the same environment

**The rule**: Use the percentage of changed pixels only to decide where to look first. With animations disabled, the same browser build and the same fonts, two captures of an unchanged page match. So open every changed region, however small, and grade it by what changed. A missing button changes less than 1% of the page and can be serious. A new banner that pushes the content down changes far more and may be no defect.

**Code patterns to flag**:
- A difference dismissed or graded by its percentage alone
- A tolerance (`maxDiffPixels`, `maxDiffPixelRatio`, `threshold`) raised until the comparison passes
- Baseline and comparison captured on different operating systems, browser builds or font versions

**See also**: RTV-DIFF-01 (canonical viewport); RTV-DIFF-06 (replacing a baseline).

---

### RTV-DIFF-06: Replace a baseline only after the user confirms it

**Severity**: MAJOR
**Authority**: AIVV runtime-visual implementation choice
**Source**: AIVV policy: a review never overwrites a baseline on its own

**The rule**: When the UI changes on purpose, ask the user before you replace a baseline, and name the route. A baseline that is replaced silently accepts every defect as the new truth. Whether baseline files are committed is the project's choice.

**Code patterns to flag**:
- CI that accepts every difference automatically (for example `--update-snapshots` in the test job)
- A baseline replaced without a look at the old and the new image

**See also**: UX-012 (confirmation or undo for destructive actions).

---

### RTV-DIFF-07: Theme-switched baseline pairs (light + dark)

**Severity**: MINOR
**Authority**: CSS `color-scheme` + `prefers-color-scheme`; Playwright `emulateMedia` API
**Source**: https://playwright.dev/docs/api/class-page#page-emulate-media — `colorScheme` option

**The rule**: For sites with light/dark theme support (any matching `prefers-color-scheme` media query or `color-scheme` CSS property), runtime screenshot evidence should capture baseline pairs: `<route>-<viewport>-light.png` + `<route>-<viewport>-dark.png`. Each theme is independently diffed. Common defect: dark-mode regression where one theme's baseline was updated but the other's was forgotten.

**Code patterns to flag**:
- Sites with dark-theme support but baseline captured at only one theme
- Theme-conditional styles that produce visually-identical output (suggests broken theme switching)

**See also**: VVT-058 (light-dark() function); VVT-061 (prefers-contrast); A11Y-071 (respect `prefers-color-scheme`).

---

### RTV-DIFF-08: Cross-browser baseline (Chromium + Firefox + WebKit)

**Severity**: MINOR / MAJOR when the layout breaks in one engine
**Authority**: Playwright multi-browser launch API
**Source**: https://playwright.dev/docs/browsers

**The rule**: For projects with explicit cross-browser support (declared in package.json `browserslist`), runtime screenshot evidence should capture a baseline per browser engine. Compare each engine only with its own baseline (RTV-DIFF-05): engines draw text and edges differently, so a comparison between engines shows differences everywhere. To find a layout break in one engine, look at the captures side by side.

**Code patterns to flag**:
- Projects with `browserslist` declaring multiple engines but baseline captured in only Chromium
- Engine-specific CSS hacks (`@supports (-webkit-touch-callout: none)`, `@-moz-document`) without per-engine baseline verification

**See also**: RTV-DIFF-01 (canonical viewport); browserslist convention.

---

## Cross-catalog See-also (back-references received)

This catalog receives cross-catalog back-cites from related rules:

- **A11Y-001** (html lang presence) → receives back-cite for RTV-AXE-10 SPA lang-switching runtime verification
- **Visual-verification triggers** → reciprocal back-cites in the catalog index, at catalog scope to avoid duplicate references on every individual rule.
- **COMP-WCAG-AAA-01** (Contrast Enhanced 7:1) → receives back-cite for RTV-CONTRAST-04 AAA runtime verification
- Note: no static A11Y rule exists for color-contrast / non-text-contrast per accessibility/README.md L40 runtime-deferred scope boundary — the runtime path (RTV-CONTRAST-*) is the canonical mechanism; there is no back-cite to inject in static A11Y for these.

Reciprocal back-citations should be updated together whenever a standard is added or revised, so source guidance and cross-references remain consistent.

## Driver-status note

Per `.aivv/lenses/visual.md` (B3 update): `runtime_driver: optional (externalized probe scaffolds + user-run Playwright JSON ingest)`. When runtime artifacts are unavailable, RTV-* findings are evidence-limited; the visual lens's static-review baseline continues with A11Y-*, UX-*, VVT-*, VD-*, DP-* rule coverage unaffected. Graceful degradation: absence of runtime artifacts does not fabricate RTV-* findings.
