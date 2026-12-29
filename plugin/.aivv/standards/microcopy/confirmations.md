# Microcopy — Confirmations & Destructive Actions

Part of [.aivv/standards/microcopy/](README.md) (MC-026..029).

### MC-026: Destructive-confirmation prose names the object and the consequence

**Severity**: MINOR
**Rationale**: "Are you sure?" gives the user nothing to check, so most people just agree. For a delete with neither a question nor an undo cite UX-012.
**Source**: https://www.nngroup.com/articles/confirmation-dialog/ ("A confirmation dialog must restate the user's request and explain what the computer is about to do"), https://developer.apple.com/design/human-interface-guidelines/alerts

**The rule**: The question before something is destroyed names the object, or how many there are, and the consequence. For the button cite MC-007 (`buttons-ctas.md`).

**Code patterns to flag**:
- `<Dialog>Are you sure?</Dialog>`, `confirm("Delete?")`, "Delete this?"

**Correct pattern**: "Delete project Acme? This permanently removes all 47 tasks and 12 comments." with `<Button>Delete project</Button>` + `<Button variant="ghost">Cancel</Button>`.

**Quick-fix hint**: Read the question aloud without the screen around it. Does it say what will be gone?

---

### MC-027: Confirm destructive actions; don't gate non-destructive actions

**Severity**: MINOR
**Rationale**: A question interrupts everyone, every time, and people learn to click it away, also before a real loss. Undo helps the few who made a mistake.
**Source**: https://www.nngroup.com/articles/confirmation-dialog/ ("Do not use confirmation dialogs for routine actions"), https://developer.apple.com/design/human-interface-guidelines/alerts (no alerts for common actions that can be undone, even destructive ones)

**The rule**: Ask first only before what cannot be undone, costs money or reaches many people (UX-012). If the system can take an action back, do it at once and offer undo; UX-013 says how long the undo stays. A warning before unsaved input is lost is right (IS-025).

**Code patterns to flag**:
- "Are you sure?" before Save, Submit or Send, or before a change to a single item
- A question before something that the system can already take back

**Correct pattern**: Toast: "Project Acme archived. Undo", with the project also in the archive.

---

### MC-028: Offer undo for reversible destructive actions when possible (see MC-027)

Same rule as [MC-027](confirmations.md); use and cite that one.

---

### MC-029: Confirmation buttons re-state the destructive action (see MC-007)

Same rule as [MC-007](buttons-ctas.md); use and cite that one.
