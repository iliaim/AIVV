# Microcopy — Buttons & CTAs

Part of [.aivv/standards/microcopy/](README.md) (MC-006..010).

### MC-006: Buttons start with verbs that describe the specific action

**Severity**: POLISH
**Rationale**: "OK", "Submit" and "Yes" say less than "Save changes", "Delete account" or "Send invitation".
**Source**: https://www.nngroup.com/articles/ok-cancel-or-cancel-ok/

**The rule**: Primary action buttons start with a verb that names the action AND, when ambiguity is possible, the object of the action. "Save" alone is acceptable when the object is unambiguous in context; "Save changes" / "Save draft" / "Save and exit" are better when the surface allows multiple save modes. For a button that destroys something cite MC-007.

**Code patterns to flag**:
- `<button>OK</button>`, `<button>Submit</button>`, `<button>Yes</button>`, `<button>No</button>` as the only label on a primary action
- `<button>Continue</button>` when there are 2+ "continue" branches in the flow (which one?)

**Correct pattern**: `<button>Save changes</button>` / `<button>Send invitation</button>`

**Quick-fix hint**: Replace generic verbs with the verb the user would say if asked "what does this button do?"

**See also**: **I18N-STR-10** (`i18n/strings.md`, "Message keys use stable namespaced identifiers") — MC-006 governs the English source-text verb choice for action buttons; I18N-STR-10 governs the key-naming convention (`button.save` rather than `button.save_changes_v2`). The two rules compose: MC-006 picks the verb wording, I18N-STR-10 ensures the key identifier survives wording iterations.

---

### MC-007: Destructive action buttons name the consequence, not just the verb

**Severity**: MINOR
**Rationale**: Many users read only the button. NN/g recommends labels that say what will happen ("Delete file", "Keep file"). Apple accepts "Delete" or "Erase" when the alert text says what is affected.
**Source**: https://www.nngroup.com/articles/confirmation-dialog/, https://developer.apple.com/design/human-interface-guidelines/alerts, https://www.nngroup.com/articles/ok-cancel-or-cancel-ok/

**The rule**: A button that deletes, archives or ends something says so, and names the object unless the dialog does: "Delete project", "Archive 12 messages". The button in the confirmation uses the same verb as the button that opened it.

**Code patterns to flag**:
- `<button>Delete</button>` in a dialog whose title and text do not name the object either
- "Yes", "OK", "Confirm" or "Continue" as the button that destroys

For "Cancel" on such a button cite MC-008.

**Correct pattern**: `<button>Delete project</button>` / `<button>Cancel subscription and lose access</button>` / `<button>Archive 12 messages</button>`

---

### MC-008: No bare "Cancel" on a button that ends an order, a booking or a subscription

**Severity**: MAJOR
**Rationale**: in a dialog, "Cancel" has a stable conventional meaning across operating systems and the web: dismiss the dialog, do not commit any pending change, no destructive side-effect. Using "Cancel" as the verb for a destructive action (canceling a subscription, canceling an order) collides with the convention and produces double-take confusion.
**Source**: https://www.nngroup.com/articles/ok-cancel-or-cancel-ok/ ("Cancel moves the user back"), https://developer.apple.com/design/human-interface-guidelines/progress-indicators (a Cancel button for a process that people can interrupt)

**The rule**: The button labeled "Cancel" closes the dialog or stops what is still running. If the destructive action is "cancel a subscription", label that button "Cancel subscription" or "End subscription" — the qualifier disambiguates from the dismiss-dialog convention.

**Code patterns to flag**:
- A modal with `<button>Cancel</button>` (dismiss) + `<button>Cancel</button>` (the destructive action) on the same screen
- Standalone "Cancel" buttons that perform a destructive operation without confirmation

**Correct pattern**: Pair "Cancel" (dismiss) with the action's specific verb ("Save", "Delete project", "End subscription").

**Not**: a "Cancel" that stops something still running, such as an upload or an export.

**Quick-fix hint**: If the button ends an order, a booking or a subscription, name what it ends.

---

### MC-009: One primary CTA per screen / dialog / form

**Severity**: MINOR
**Rationale**: Visually competing primary CTAs ("Save AND Cancel both styled `variant="primary"`") destroy the visual signal that primary buttons are supposed to carry. Hick's Law operationalized: one obvious primary action reduces decision time.
**Source**: https://design-system.service.gov.uk/components/button/ ("Avoid using multiple default buttons on a single page")

**The rule**: A rendered screen, dialog, or form has at most one `variant="primary"` button. Secondary actions are `variant="secondary"` / `variant="ghost"` / `variant="link"`.

**Code patterns to flag**:
- Two or more `<Button variant="primary">` rendered in the same modal or form subtree
- Side-by-side "Save" and "Cancel" both styled as filled/colored primary buttons

**Correct pattern**: `<Button variant="primary">Save changes</Button>` + `<Button variant="ghost">Cancel</Button>`

**Quick-fix hint**: Ask "if the user could only click one of these, which would it be?" — that's the primary. Everything else is secondary.

---

### MC-010: Button labels in sentence case (not Title Case, not ALL CAPS)

**Severity**: POLISH
**Rationale**: Sentence case ("Save changes") matches the predominant casing convention used in major web design systems (Polaris, Atlassian, Material 3, GOV.UK). ALL CAPS for full words reduces legibility for users skimming UI and reads as shouting in conversational contexts; established UX-writing guidance reserves ALL CAPS for short single-word labels at most.
**Source**: https://atlassian.design/foundations/content/language-and-grammar

**The rule**: Button labels use sentence case by default. Title Case is acceptable only when the project's design system or brand guideline mandates it. ALL CAPS is acceptable as a *visual treatment* (CSS `text-transform: uppercase`) for short single-word labels in some design systems; the source string itself stays in sentence case.

**Code patterns to flag**:
- `<button>Save Changes</button>` / `<button>SAVE CHANGES</button>` (with no design-system mandate)
- ALL CAPS in the source string rather than via CSS

**Correct pattern**: `<button>Save changes</button>` (with optional `text-transform: uppercase` in CSS if visual style demands).

**Quick-fix hint**: Default to sentence case unless the design system explicitly says otherwise.
