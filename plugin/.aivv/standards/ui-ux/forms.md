# UI/UX — Form UX

Part of [.aivv/standards/ui-ux/](README.md) (UX-001..007).

### UX-001: Every input must have a programmatically-associated `<label>`

**Severity**: MAJOR
**Rationale**: Label-less inputs break screen readers, defeat click-to-focus (bad for motor-impaired users), and fail auto-translation — users don't know what to type.
**Source**: https://www.smashingmagazine.com/2018/06/placeholder-attribute/

**The rule**: Every form control carries either a wrapping `<label>` or an explicit `for=`/`id=` pair. `aria-label` is an exception only when a visible label is intentionally omitted (e.g., search icon button).

**Code patterns to flag**:
- `<input type="text" placeholder="Email">` with no sibling/wrapping `<label>`
- `<label>Email</label><input ...>` with no `for`/`id` binding
- Floating-label libraries where the label element is decorative only

**Correct pattern**:
```jsx
<label htmlFor="email">Email</label>
<input id="email" type="email" name="email" autoComplete="email" />
```

**Quick-fix hint**: Add `<label htmlFor={id}>` outside the input, not as placeholder text.

---

### UX-002: Do not use placeholder text as the only label

**Severity**: MAJOR
**Rationale**: A placeholder vanishes as soon as the user types, is often low-contrast, and is easily mistaken for a value that is already there, so users skip the field.
**Source**: https://www.nngroup.com/articles/form-design-placeholders/, https://design-system.service.gov.uk/components/text-input/#avoid-placeholder-text

**The rule**: A placeholder is at most an extra example. It never replaces a visible `<label>`, and a format that the user must follow belongs in help text that stays visible.

**Code patterns to flag**:
- `<input placeholder="Email">` with no visible label element
- `<input placeholder="Name *">` using placeholder to convey required state
- A required format that is only in the placeholder (`placeholder="DD.MM.YYYY"`) (MINOR)
- CSS that hides the `<label>` with `display: none` while retaining the placeholder

**Correct pattern**:
```jsx
<label htmlFor="phone">Phone number</label>
<p id="phone-hint">With country code, for example +1 555 0123</p>
<input id="phone" type="tel" autoComplete="tel" aria-describedby="phone-hint" />
```

**Quick-fix hint**: Keep the label and the format outside the input.

---

### UX-003: Forms must block a double submit while a request is in flight

**Severity**: CRITICAL
**Rationale**: Users double-click, or click again when a form is slow. Without a guard, that creates duplicate orders, payments or records.
**Source**: https://www.bennadel.com/blog/4419-the-user-experience-ux-of-disabled-form-buttons.htm

**The rule**: While a request is in flight, a second submit must do nothing. Disable the submit control, or give it `aria-disabled="true"` and return early in the submit handler; the second way keeps keyboard focus on the button. A server that ignores a repeated submission ID also satisfies this rule.

**Code patterns to flag**:
- An async submit handler with no pending state, no early return and no submission ID
- A spinner next to a button that can still submit

**Correct pattern**:
```jsx
<button type="submit" disabled={isSubmitting}>
  {isSubmitting ? "Saving…" : "Save changes"}
</button>
```

**Quick-fix hint**: Bind `disabled` to the same state that drives the loading UI.

---

### UX-004: Show a field error on blur or on submit, next to the field

**Severity**: MAJOR
**Rationale**: An error that appears while someone is still typing, or before they have typed anything, reads as a scolding. An error shown only at the top of the page sends them looking for the field.
**Source**: https://www.nngroup.com/articles/errors-forms-design-guidelines/ (inline validation "as soon as the user has finished filling in a field"), https://design-system.service.gov.uk/patterns/validation/ (check only on submit)

**The rule**: Show a field's error after the user leaves the field, or on submit; both are fine. Never show it on first render or while the user is typing. Live feedback is fine for password strength and for whether a username is free. Put each error next to its field and link the two (A11Y-013). A summary at the top is an addition, not a replacement.

**Code patterns to flag**:
- `onChange` handlers that set a field's error on every keystroke
- Errors visible on first render, or an effect that validates on mount
- Errors shown only in a top summary or a toast, with nothing at the field

**Correct pattern**:
```jsx
<label htmlFor="email">Email</label>
<input id="email" aria-describedby="email-error" aria-invalid={!!error}
  onBlur={validate} />
{error && <p id="email-error" role="alert">{error}</p>}
```

**Quick-fix hint**: Keep a `touched` flag per field, set it on blur and on submit, and show the error only when it is set.

---

### UX-005: Error messages must say what went wrong and how to fix it

**Severity**: MAJOR
**Rationale**: "Invalid input" or "ERROR 500" leaves the user unable to recover; users contact support or abandon the flow.
**Source**: https://design-system.service.gov.uk/components/error-message/, https://www.nngroup.com/articles/error-message-guidelines/
**See also**: UX-028 (`progressive-enhancement.md`, wording), MC-017 (`microcopy/errors.md`, codes and stack traces), UX-004 (when and where to show it)

**The rule**: An error message says what went wrong and what the user can do about it, in the same words as the field label. When the fix is obvious, naming the problem is enough: "Enter your email address" or "Email is required" is complete for an empty required field. When the user can do nothing, say so and offer a retry or a contact.

**Code patterns to flag**:
- Text that says nothing: `"Invalid"`, `"Error"`, `"Wrong format"`, `"Check your input"`, `"Something went wrong"` on its own
- A problem whose fix is neither obvious nor stated (`"Password is invalid."`)

**Correct pattern**:
```jsx
<p role="alert">Enter an email address in the format name@example.com</p>
<p role="alert">We couldn't reach the server. Check your connection and try again.</p>
```

**Quick-fix hint**: Map backend error codes to sentences at the UI boundary. For a format error, show the expected format.

---

### UX-006: Use the `autocomplete` attribute on standard fields

**Severity**: MAJOR
**Rationale**: Missing `autocomplete` defeats browser/password-manager autofill — users abandon on mobile where typing is painful.
**Source**: https://web.dev/learn/forms/autofill

**The rule**: Standard fields (email, tel, name, address, username, password, one-time codes) carry the correct `autocomplete` token.

**Code patterns to flag**:
- `<input type="email" name="email">` with no `autocomplete="email"`
- `<input type="password">` with no `autocomplete="current-password"` or `"new-password"`
- `autocomplete="off"` on account / payment / contact fields without a documented reason

**Correct pattern**:
```jsx
<label>Email <input type="email" name="email" autoComplete="email" /></label>
<label>Password <input type="password" name="password" autoComplete="current-password" /></label>
```

**Quick-fix hint**: Consult MDN's autocomplete token list; default to specific tokens over `off`.

**See also**: A11Y-061 (`accessibility/forms.md`) — WCAG 1.3.5 personal-info-field token authority (this rule defers to A11Y-061 for the canonical token enumeration). **VVT-059** (`visual-verification-triggers/state-interaction.md`) — runtime-verification trigger when code adds or changes `autocomplete` token-list attributes; UX-006 defines the conversion-rate policy ("standard fields carry the correct token"), VVT-059 flags when code changes warrant runtime check (browser autofill UI variation, password-manager respect of `autocomplete="off"`, Firefox dynamic-state persistence).

---

### UX-007: Mark required or optional fields the same way in the whole form

**Severity**: MINOR
**Rationale**: When a form does not show which fields are required, users find out from an error.
**Source**: https://www.nngroup.com/articles/required-fields/, https://design-system.service.gov.uk/patterns/question-pages/

**The rule**: Pick one convention per form: mark every required field, or mark every optional one with "(optional)". NN/g recommends marking required fields. GOV.UK marks only optional ones and never uses asterisks. Either works if the form is consistent. For the `required` attribute see A11Y-012.

**Code patterns to flag**:
- A form that mixes required and optional fields and marks neither
- A form that marks some required fields and not others, or uses both conventions
- `*` in labels with no text that explains it

**Correct pattern**:
```jsx
<label htmlFor="phone">Phone number (optional)</label>
<input id="phone" type="tel" autoComplete="tel" />
```

**Quick-fix hint**: Choose the convention with fewer marks and apply it to every field.
