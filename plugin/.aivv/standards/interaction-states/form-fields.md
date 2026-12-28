# Interaction States — Form Fields & Inputs

Part of [.aivv/standards/interaction-states/](README.md) (IS-006..012).

### IS-006: Form fields must support all standard states

**Severity**: MINOR
**Rationale**: A `<input>` without explicit handling for `disabled`, `readonly`, `required`, validation, and submission states leads to missing-state defects discovered post-launch.
**Source**: https://design-system.service.gov.uk/components/text-input/

**The rule**: form-field components handle the full state inventory: `empty | typing | valid | invalid | disabled | readonly | submitting | submitted`. Each state has an explicit visual treatment.

**Code patterns to flag**:
- Custom `<Field>` components with no `disabled` prop pass-through to underlying `<input>`
- `<input>` styling that doesn't change on `:disabled` (looks active when it isn't)
- Forms where submit-in-flight state isn't reflected on inputs (user can edit during submit)

**Correct pattern**: comprehensive state styling; submit-in-flight disables editable fields.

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

### IS-010: Long-running forms must surface progress

**Severity**: MINOR
**Rationale**: Submit operations exceeding ~3 seconds with no progress indication trigger Doherty-threshold violation (HEU-LUX-doherty, lives in `ux-heuristics/laws-of-ux/timing-perception.md`) and user re-click.
**Source**: https://lawsofux.com/doherty-threshold/

**The rule**: submit operations expected to take >3s show progress (spinner, progress bar, "Uploading 3 of 5 files…").

**Code patterns to flag**:
- File-upload submit with no progress percentage
- Multi-stage submit (e.g., create + send notification + log) without staged feedback
- Forms doing >1s of client-side work before submit without "Preparing…" state

**Correct pattern**: progress UI scaled to operation duration; staged updates for multi-stage.

**Quick-fix hint**: under realistic latency, how long does the user wait? Add progress at the right granularity.

---

### IS-011: Password fields must support show/hide toggle

**Severity**: MINOR
**Rationale**: Hidden password fields prevent users from verifying their input — a common cause of failed login. Show/hide toggle (eye icon) is established convention.
**Source**: https://www.nngroup.com/articles/stop-password-masking/

**The rule**: password fields offer a show/hide toggle. The toggle is keyboard-operable and announced to screen readers.

**Code patterns to flag**:
- `<input type="password">` with no associated show/hide control
- Show/hide implemented as click-only (no keyboard handler) or with no aria-label

**Correct pattern**: `<button type="button" aria-pressed={showing} onClick={toggle} aria-label="Show password">👁</button>` adjacent to input. Without `type="button"` the toggle submits the form.

**Quick-fix hint**: a user with a complex password — can they verify it before submitting?

---

### IS-012: Autofocus must be used sparingly

**Severity**: MINOR
**Rationale**: Autofocus moves focus without user request, breaking screen-reader linear-read context and surprising keyboard users. Only acceptable on dedicated single-purpose surfaces (login page, search page).
**Source**: https://design-system.service.gov.uk/get-started/labels-legends-headings/

**The rule**: autofocus only on surfaces whose sole purpose is a single primary input (login form, search dialog, modal with single field). Multi-field forms should not autofocus.

**Code patterns to flag**:
- `<input autoFocus>` on the first field of a multi-field form
- Modal dialogs autofocusing fields when the modal has multiple primary actions
- Pages autofocusing inputs that aren't the page's sole purpose

**Correct pattern**: autofocus only on single-input surfaces; otherwise, leave focus to the user.

**Quick-fix hint**: a screen-reader user lands on this page. Does autofocus help or disrupt?
