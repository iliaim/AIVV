# Accessibility — ARIA fundamentals

Part of [.aivv/standards/accessibility/aria/](README.md) (A11Y-024..029). These rules cover the "first rule of ARIA" and the name/label/state/live-region foundations that the APG widget patterns (A11Y-045..060 in [`apg-widgets.md`](apg-widgets.md)) build on.

### A11Y-024: Prefer native HTML over ARIA (first rule of ARIA)

**Severity**: POLISH; a control that the keyboard cannot reach or use is A11Y-017
**WCAG**: none (best practice)
**Source**: https://www.w3.org/TR/using-aria/#rule1

**The rule**: If a native HTML element or attribute provides the needed semantics and behavior, use it instead of repurposing a generic element with ARIA. A generic element with the right role, name and keys works too, but is easier to break.

**Code patterns to flag**:
- `<div role="button">` where `<button>` would work
- `<div role="link">` instead of `<a href>`
- `<div role="navigation">` instead of `<nav>`
- `<div role="heading" aria-level="2">` instead of `<h2>`

**Correct pattern**:
```html
<button type="button">Open</button>
<nav aria-label="Primary">…</nav>
<h2>Section title</h2>
```

**Quick-fix hint**: Replace the role-decorated `<div>` with the native element.

---

### A11Y-025: Do not put `aria-hidden="true"` on focusable elements or their ancestors

**Severity**: CRITICAL
**WCAG**: 4.1.2 Level A
**Source**: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-hidden

**The rule**: `aria-hidden="true"` removes an element (and its subtree) from the accessibility tree. Applying it to an element that can receive focus — or that contains one — makes it operable but invisible to assistive tech. A field that nothing focuses, such as a honeypot with `tabindex="-1"`, is fine.

**Code patterns to flag**:
- `aria-hidden="true"` on a `<button>`, `<a href>`, `<input>`, `<select>` or `<textarea>` that Tab can reach
- `aria-hidden="true"` on a container that holds any of the above

**Correct pattern**:
```html
<!-- icon is decoration; button itself is not hidden -->
<button type="button">
  <svg aria-hidden="true" focusable="false">…</svg>
  Delete
</button>
```

**Quick-fix hint**: Move `aria-hidden="true"` onto the decorative descendant (icon); never on interactive or interactive-containing elements.

---

### A11Y-026: `aria-label` / `aria-labelledby` require a valid target element

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A
**Source**: https://www.w3.org/TR/wai-aria-1.2/#aria-labelledby

**The rule**: `aria-labelledby` must reference `id` values that exist in the DOM; `aria-label` must have a non-empty string. An `id` in `aria-describedby` has to exist while its text is shown: an error that is rendered only when it occurs is fine (A11Y-013). These attributes apply to elements with a role that accepts naming (most interactive and landmark roles).

**Code patterns to flag**:
- `aria-labelledby="xyz"` where `id="xyz"` is not in the document. If the element still gets a name from its own text or label: POLISH
- `aria-label=""` does nothing (POLISH). For a control that then has no name cite A11Y-009
- `aria-label` on a `<div>` / `<span>` with no role — ignored by AT

**Correct pattern**:
```html
<button type="button" aria-labelledby="saveBtnLabel">
  <span id="saveBtnLabel">Save changes</span>
</button>

<nav aria-label="Footer">…</nav>
```

**Quick-fix hint**: Verify the referenced `id` exists; remove empty labels.

**See also**: **COMP-WCAG-AAA-07** (`compliance/wcag-aaa.md`, "Identify purpose of UI components, icons, and regions") — A11Y-026 enforces correct attachment of `aria-label` / `aria-labelledby` to elements with naming-capable roles (WCAG 4.1.2 A); COMP-WCAG-AAA-07 builds on this baseline to require that the accessible names themselves convey component purpose programmatically (WCAG 1.3.6 AAA).

---

### A11Y-027: Accessible name must include visible label text (Label in Name)

**Severity**: MAJOR
**WCAG**: 2.5.3 Level A
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/label-in-name.html

**The rule**: If a control has visible text, its accessible name (from `aria-label` or `aria-labelledby`) must contain the visible words in the same order — otherwise voice-control users cannot reach it by speaking what they see. Case, punctuation and symbols do not count: a button that shows × may be called "Close", and one that shows ↑ "Move up".

**Code patterns to flag**:
- `<button aria-label="Submit form">Save</button>` (visible "Save" is absent from the accessible name)

**Correct pattern**:
```html
<button type="button" aria-label="Save changes">Save</button>
<!-- visible "Save" is a substring of accessible name "Save changes" -->
```

**Quick-fix hint**: Include the visible text at the start of the `aria-label`, or drop the `aria-label` and let the visible text become the accessible name.

**See also**: COMP-WCAG-AAA-07 and COMP-WCAG-AAA-10 (`compliance/wcag-aaa.md`), Level AAA: icons whose purpose software can read, and link text that is clear without the text around it.

---

### A11Y-028: `role="alert"` / `role="status"` / `aria-live` must be present before content changes

**Severity**: MAJOR
**WCAG**: 4.1.3 Level AA
**Source**: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions

**The rule**: Live-region containers must exist in the DOM before their content is updated. A `role="status"` or `aria-live` region created together with its text is often not announced. `role="alert"` usually is even then, but an existing container is more reliable.

**Code patterns to flag**:
- `role="status"` or `aria-live` region created in the same step as its text: render the empty region first
- `aria-live="assertive"` on non-urgent status (confirmations, saves) — should be `polite`
- `role="alert"` *and* `aria-live="assertive"` on the same element: redundant, and VoiceOver on iOS reads the text twice (MINOR)

**Correct pattern**:
```jsx
{/* region persists in the tree, text swaps in on update */}
<div role="status" aria-live="polite">{statusText}</div>

{/* critical errors only */}
<div role="alert">{error ?? ""}</div>
```

**Quick-fix hint**: Render the live region once as empty; update its text later. Reserve `assertive`/`alert` for errors and time-critical warnings.

**See also**: COMP-WCAG-AAA-11 (`compliance/wcag-aaa.md`): changes that the user did not ask for. COMP-APG-04 (`compliance/aria-apg-full.md`): a feed is not a live region. COMP-APG-10: a changing number without a meaningful maximum is plain text, and a live region only when people need to hear every change.

---

### A11Y-029: Use `disabled` on native controls; `aria-disabled` only when needed

**Severity**: MINOR
**WCAG**: 4.1.2 Level A
**Source**: https://www.w3.org/TR/wai-aria-1.2/#aria-disabled

**The rule**: Native form controls should use the `disabled` attribute (removes from tab order, blocks interaction). Use `aria-disabled="true"` only when the control must remain focusable (e.g., to explain *why* it's disabled) — and then block activation in JS.

**Code patterns to flag**:
- `<div role="button" disabled>` (`disabled` is not valid on `<div>`)
- `aria-disabled="true"` on a control with no JS guard against click/Enter/Space
- "Disabled" styling via CSS class alone, with no `disabled` / `aria-disabled` attribute

**Correct pattern**:
```html
<button type="submit" disabled>Save</button>

<button type="submit" aria-disabled="true" onClick={guardedSave}>
  Save (fix errors first)
</button>
```

**Quick-fix hint**: Use `disabled` unless the element must stay focusable; if `aria-disabled`, block the action in the handler.

**See also**: COMP-APG-02 (`compliance/aria-apg-full.md`): a group of checkboxes in which some are disabled. COMP-APG-11: the splitter of a collapsed pane stays usable, so it gets no `aria-disabled`.
