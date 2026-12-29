# Interaction States — Navigation & Routing

Part of [.aivv/standards/interaction-states/](README.md) (IS-024..026).

### IS-024: Navigation must indicate current location (see UX-015)

Same rule as [UX-015](../ui-ux/navigation.md); use and cite that one.

---

### IS-025: Back-nav must not lose a half-finished form

**Severity**: MAJOR
**Rationale**: Users who leave a half-finished form and come back expect their work intact.
**Source**: https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event ("listen for `beforeunload` only when users have unsaved changes")

**The rule**: In a long or multi-step form, what the user has typed survives going back and forward, or a warning comes before it is lost. A short form needs neither; a warning there only annoys. For filters see UX-022 (`ui-ux/data-performance.md`).

**Code patterns to flag**:
- A long or multi-step form kept only in component state, with no saved draft and no warning
- A `beforeunload` handler that is always active, also when nothing has changed (MINOR)

**Correct pattern**: a draft in session storage (not passwords or card data), or `beforeunload` and the router's equivalent while there are unsaved changes.

**Quick-fix hint**: fill out half the form, navigate away, come back. Is the work intact?

---

### IS-026: Links that leave the page in a new tab must say so (see A11Y-019)

Only a link that opens a new tab or window has to say so: use and cite [A11Y-019](../accessibility/interactive-elements.md). A link to another site needs no mark.
