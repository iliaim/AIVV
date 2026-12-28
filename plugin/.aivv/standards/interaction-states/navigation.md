# Interaction States — Navigation & Routing

Part of [.aivv/standards/interaction-states/](README.md) (IS-024..026).

### IS-024: Navigation must indicate current location (see UX-015)

Same rule as [UX-015](../ui-ux/navigation.md); use and cite that one.

---

### IS-025: Back-nav must preserve form / filter state

**Severity**: MAJOR
**Rationale**: Users who navigate away from a partially-completed form and return expect their work intact. SPA back-nav that resets form state produces data loss.
**Source**: https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event (warning about unsaved changes)

**The rule**: form state and filter state survive back-navigation. URL-driven where possible (`?filter=active`); session-storage backed for in-progress forms; warning prompt on dirty-form navigation.

**Code patterns to flag**:
- Forms backed only by component state with no persistence
- Filters in component state (lost on route change)
- Navigation away from dirty forms with no `beforeunload` / framework-equivalent confirm

**Correct pattern**: filters in URL; draft state in session-storage; route-change confirm on dirty forms.

**Quick-fix hint**: fill out half the form, navigate away, come back. Is the work intact?

---

### IS-026: External links must be marked

**Severity**: MINOR
**Rationale**: Links that leave the application without indication surprise users — violating user-control (HEU-NN3) and Jakob's-Law convention (HEU-LUX-jakob, lives in `ux-heuristics/laws-of-ux/mental-models.md`).
**Source**: https://www.nngroup.com/articles/new-browser-windows-and-tabs/

**The rule**: external links visually marked (icon, "External" label) and announced to assistive tech (visually hidden text). If opening in a new tab, communicate that.

**Code patterns to flag**:
- `<a href="https://other-domain.com">` with no external indicator
- `target="_blank"` without indication ("opens in new tab")

**Correct pattern**: `<a href={url} target="_blank">Billing docs<span className="sr-only"> (opens in new tab)</span> <ExternalIcon aria-hidden="true" /></a>`. An `aria-label` would replace the link text.

**Quick-fix hint**: would the user be surprised when this link launches a new tab or leaves the app?
