# Microcopy — Error Messages

Part of [.aivv/standards/microcopy/](README.md) (MC-016..021).

### MC-016: Error messages tell the user what's wrong AND what to do (see UX-005)

Same rule as [UX-005](../ui-ux/forms.md); use and cite that one.

---

### MC-017: Don't expose stack traces, error codes, or exception class names to users

**Severity**: MAJOR
**Rationale**: Stack traces leak internal architecture, alarm non-technical users, and obscure the actual problem. Error codes alone ("Error E_PERMISSION_DENIED") are meaningless without a lookup.
**Source**: https://www.nngroup.com/articles/error-message-guidelines/

**The rule**: User-facing error messages are written in plain language. Error codes can be present *in addition to* the plain-language message (helpful when users contact support), but never instead of.

**Code patterns to flag**:
- `catch(e) { showError(e.message) }` where `e.message` is "Cannot read properties of undefined (reading 'foo')"
- Error UIs that render the full exception object's `toString()`
- Plain error code with no human-readable explanation

**Correct pattern**: `catch(e) { logger.error(e); showError("We couldn't save your changes. Try again or contact support if this keeps happening.") }`

**Quick-fix hint**: Does the text come from the exception (`e.message`, `String(e)`) or from a raw answer of the server? Then look at what the user would read.

---

### MC-018: Validation error placement: next to the field, not in a top banner only (see UX-004)

Same rule as [UX-004](../ui-ux/forms.md); use and cite that one.

---

### MC-019: Color is not the only carrier of error state (see A11Y-032)

Same rule as [A11Y-032](../accessibility/color-motion.md); use and cite that one.

---

### MC-020: Distinguish "couldn't" (system) from "can't" (rule)

**Severity**: MINOR
**Rationale**: After a system failure (network, server) the user should try again. After a broken rule (validation, permission) the user should change the input. Wording that mixes them up sends the user the wrong way.
**Source**: https://www.nngroup.com/articles/error-message-guidelines/ (say what happened and what helps); the two words are AIVV's choice

**The rule**: Use "We couldn't…" for transient system failures (suggests retry). Use "You can't…" / "X is not allowed…" for policy enforcement (suggests change-input). Pair the framing with the appropriate recovery affordance.

**Code patterns to flag**:
- "You can't save" used for a network error (the user CAN save; the system just failed this time)
- "Couldn't validate email" used for a format error (the system DID validate; the email is just wrong)

**Correct pattern**: "We couldn't reach the server — try again." / "Email format isn't recognized — check for typos."

**Quick-fix hint**: Will retrying the same input fix it? "Couldn't…" If the user must change input, "Can't…" / "Not valid because…"

---

### MC-021: Don't show errors before the user has had a chance to act (see UX-004)

Same rule as [UX-004](../ui-ux/forms.md); use and cite that one.
