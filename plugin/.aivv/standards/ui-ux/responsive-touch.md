# UI/UX — Responsive & Touch

Part of [.aivv/standards/ui-ux/](README.md) (UX-018..019).

### UX-018: Include the viewport meta tag; don't disable user scaling

**Severity**: MAJOR
**Rationale**: Missing viewport tag breaks mobile layouts; `user-scalable=no` blocks low-vision users from zooming.
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Viewport_meta_tag

**The rule**: Every page has `<meta name="viewport" content="width=device-width, initial-scale=1">`. Do not set `maximum-scale=1` or `user-scalable=no`.

**Code patterns to flag**:
- Missing `<meta name="viewport">` in `<head>`
- `user-scalable=no` or `maximum-scale=1` / `maximum-scale=1.0` in viewport content
- `initial-scale` other than `1`

**Correct pattern**:
```html
<meta name="viewport" content="width=device-width, initial-scale=1" />
```

**Quick-fix hint**: Never lock zoom; zoom accessibility outweighs "pixel-perfect mobile".

---

### UX-019: Interactive targets must have a minimum 24×24 CSS-pixel hit area

Same rule as [A11Y-040](../accessibility/interactive-elements.md), which also lists the exceptions; use and cite that one.
