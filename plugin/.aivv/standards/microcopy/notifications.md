# Microcopy — Notifications & Toasts

Part of [.aivv/standards/microcopy/](README.md) (MC-033..035).

### MC-033: Toasts auto-dismiss; persistent notifications remain until acknowledged (see UX-013)

Same rule as [UX-013](../ui-ux/feedback-confirmation.md); use and cite that one.

---

### MC-034: Notifications include a dismiss control

**Severity**: MINOR
**Rationale**: Some users want the message gone at once; others need longer to read it. This is good practice. What WCAG requires of a timer is in UX-013.
**Source**: https://atlassian.design/components/flag/usage

**The rule**: A banner or toast that the user can ignore has a close button with an accessible name. One that reports an unsolved problem may stay until the problem is solved. The timer of a toast pauses while the pointer or focus is on it.

**Code patterns to flag**:
- A banner or toast that stays on screen and has no close button, although it asks nothing of the user
- Toasts with no close button that hold information shown nowhere else
- Auto-dismiss timers that don't pause on hover or focus

**Correct pattern**: Toast component renders a close `<button aria-label="Dismiss">×</button>` and pauses dismiss on hover/focus.

---

### MC-035: Notifications convey severity through more than color (see A11Y-032)

Same rule as [A11Y-032](../accessibility/color-motion.md); use and cite that one.
