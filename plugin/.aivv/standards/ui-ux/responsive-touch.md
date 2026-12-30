# UI/UX — Responsive & Touch

Part of [.aivv/standards/ui-ux/](README.md) (UX-018..019).

### UX-018: Include the viewport meta tag

**Severity**: MAJOR
**Rationale**: Without the tag a phone lays the page out as wide as a desktop and shows it tiny.
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Viewport_meta_tag

**The rule**: Every page has `<meta name="viewport" content="width=device-width, initial-scale=1">`.

**Code patterns to flag**:
- No `<meta name="viewport">` in the finished page. Look at the framework first: Next.js adds the tag itself
- `initial-scale` other than `1`
- For `user-scalable=no` or `maximum-scale=1` cite A11Y-034

**Correct pattern**:
```html
<meta name="viewport" content="width=device-width, initial-scale=1" />
```

---

### UX-019: Interactive targets must have a minimum 24×24 CSS-pixel hit area

Same rule as [A11Y-040](../accessibility/interactive-elements.md), which also lists the exceptions; use and cite that one.
