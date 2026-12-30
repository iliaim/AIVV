# Interaction States — Form Fields & Inputs

Part of [.aivv/standards/interaction-states/](README.md) (IS-006..012).

### IS-006: Form fields must support all standard states

**Severity**: MINOR
**Rationale**: A `<input>` without explicit handling for the `disabled`, `readonly`, `required` and validation states leads to missing-state defects discovered post-launch.
**Source**: https://design-system.service.gov.uk/components/text-input/

**The rule**: form-field components handle the full state inventory: `empty | typing | valid | invalid | disabled | readonly`. Each state has an explicit visual treatment. While the form is being sent, the fields stay enabled: browsers do not send a disabled field, and it loses the keyboard focus. Blocking a second submit (UX-003) is enough.

**Code patterns to flag**:
- Custom `<Field>` components with no `disabled` prop pass-through to underlying `<input>`
- `<input>` styling that doesn't change on `:disabled` (looks active when it isn't)
- A submit handler that disables the fields of a form with an `action`: the server receives none of them (MAJOR)

**Correct pattern**: a style for each of these states, and a component that passes `disabled` and `readonly` on to its `<input>`.

**Quick-fix hint**: enumerate the states your field can be in. Does the rendering distinguish each?

---

### IS-007: Validation errors must display inline at the field (see UX-004)

Same rule as [UX-004](../ui-ux/forms.md); use and cite that one.

---

### IS-008: Validation must run after first interaction, not on render (see UX-004)

Same rule as [UX-004](../ui-ux/forms.md); use and cite that one.

---

### IS-009: Forms must guard against double-submit (see UX-003)

Same rule as [UX-003](../ui-ux/forms.md); use and cite that one.

---

### IS-010: Long-running forms must surface progress (see IS-001, MC-032)

Use and cite the rule for the defect you see: [IS-001](buttons-ctas.md) (nothing shows that the submit is running), [MC-032](../microcopy/loading-progress.md) (it can take more than 10 seconds and does not show how far it is).

---

### IS-011: Password fields must support show/hide toggle

**Severity**: POLISH
**Rationale**: Hidden password fields prevent users from verifying their input — a common cause of failed login. Show/hide toggle (eye icon) is established convention.
**Source**: https://www.nngroup.com/articles/stop-password-masking/

**The rule**: password fields offer a show/hide toggle. The toggle is keyboard-operable and announced to screen readers.

**Code patterns to flag**:
- `<input type="password">` with no associated show/hide control
- For a toggle that the keyboard cannot reach cite A11Y-017, for one without a name A11Y-009

**Correct pattern**: `<button type="button" aria-pressed={showing} onClick={toggle} aria-label="Show password">👁</button>` adjacent to input. Without `type="button"` the toggle submits the form.

**Quick-fix hint**: a user with a complex password — can they verify it before submitting?

---

### IS-012: Autofocus must be used sparingly

**Severity**: MINOR
**Rationale**: Autofocus moves focus without user request, breaking screen-reader linear-read context and surprising keyboard users.
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/autofocus

**The rule**: on page load, autofocus only where the page's sole purpose is one input (login, search). In a modal dialog focus has to start somewhere, and `autofocus` is a good way to say where (A11Y-049 in `accessibility/aria/apg-widgets.md`).

**Code patterns to flag**:
- `<input autoFocus>` on the first field of a multi-field form that is not in a dialog
- Pages autofocusing inputs that aren't the page's sole purpose

**Correct pattern**: autofocus on single-input pages and in dialogs; elsewhere, leave focus to the user.

**Quick-fix hint**: a screen-reader user lands on this page. Does autofocus help or disrupt?
