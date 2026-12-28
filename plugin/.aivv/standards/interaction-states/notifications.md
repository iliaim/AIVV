# Interaction States — Notifications & Toasts

Part of [.aivv/standards/interaction-states/](README.md) (IS-027..030).

### IS-027: Toasts must be dismissible (see UX-013)

Same rule as [UX-013](../ui-ux/feedback-confirmation.md); use and cite that one.

---

### IS-028: Toasts must not stack indefinitely

**Severity**: MINOR
**Rationale**: Unbounded toast stacks block primary content and create attention overflow. Material limits to one snackbar at a time; web convention is 3–5 max.
**Source**: https://m3.material.io/components/snackbar + general toast-stack pattern

**The rule**: toast container limits visible stack (1–5); excess queues or replaces. Identical-content toasts dedupe (don't show "Saved" 7 times in 3 seconds).

**Code patterns to flag**:
- Toast manager allowing unlimited concurrent toasts
- `setToast(...)` called in a tight loop with no debounce / dedup
- Toast component rendering `toasts.map(...)` without slice/limit

**Correct pattern**: cap visible toasts (e.g., 3); queue or drop excess; dedupe identical content.

**Quick-fix hint**: trigger 10 toasts rapidly. Does the screen flood, or does it cap gracefully?

---

### IS-029: Live-region announcements must respect priority

**Severity**: MINOR
**Rationale**: ARIA live regions broadcast updates to screen readers; misconfigured priority spams users (everything `aria-live="assertive"`) or misses updates (everything `polite`).
**Source**: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions

**The rule**: `aria-live="polite"` for non-urgent updates (success, info); `aria-live="assertive"` for urgent (error, alert). Don't apply assertive to routine confirmations.

**Code patterns to flag**:
- `<Toast aria-live="assertive">` for routine "Saved" confirmations
- Error toasts with `aria-live="polite"` (screen-reader user misses critical info)
- Live regions that re-announce same content on every render

**Correct pattern**: severity-driven politeness; stable content (no re-announce on identical state).

**Quick-fix hint**: a screen-reader user receives every announcement. Is the priority right for each?

---

### IS-030: Critical errors must surface persistently, not via auto-dismissed toast (see UX-013, UX-011)

Covered by [UX-013](../ui-ux/feedback-confirmation.md) (errors stay until dismissed) and [UX-011](../ui-ux/state-handling.md) (an error on the screen itself, with a way to recover); use and cite those.
