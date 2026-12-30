# Interaction States — Buttons & CTAs

Part of [.aivv/standards/interaction-states/](README.md) (IS-001..005).

### IS-001: Async-action button must render a loading state

**Severity**: MAJOR
**Rationale**: When nothing changes after a click, users think that it did not work. They click again or leave before the work is done.
**Source**: https://www.nngroup.com/articles/response-times-3-important-limits/ ("For delays of more than 1 second, indicate to the user that the computer is working on the problem")

**The rule**: An action that can take longer than a second shows that it is running: another label ("Saving…"), a spinner in the button or a progress indicator next to it. One that is done at once, such as copying to the clipboard, needs no such sign.

**Code patterns to flag**:
- A click or submit handler that waits for a request while nothing on the screen changes: `<button onClick={async () => { await save(); }}>`
- An `isLoading` or `pending` state that is set and never shown

**Correct pattern**: `<button disabled={loading}>{loading && <Spinner aria-hidden="true" />} {loading ? "Saving…" : "Save"}</button>` (or framework equivalent). A button that shows only a spinner loses its accessible name.

**Quick-fix hint**: from each async handler, trace forward: does any UI element render differently while the await is pending?

**See also**: UX-008 (a view that loads its data), UX-003 (a second click must do nothing), UJ-ACT-01 (nobody sees that the action took effect).

---

### IS-002: Async-action button must clear its loading state, also when the action fails

**Severity**: MAJOR
**Rationale**: A button that clears `loading=false` only in the success branch leaves the user permanently locked out of the action when an error occurs, masquerading as a hung UI.
**Source**: https://react.dev/reference/react/useState + general async-handler best practice

**The rule**: every `setLoading(true)` must be paired with `setLoading(false)` in a `finally` block (or equivalent) — not in `try` alone. The exception is a success that leaves the page, such as a redirect to a payment: then clear it only in `catch`. `finally` would open the button again while the next page loads, and a second click orders twice.

**Code patterns to flag**:
- `try { await ...; setLoading(false); } catch (e) { setError(e); }` (no finally — error path leaves loading=true)
- Promise chains with `.then(() => setLoading(false))` and no `.catch().finally()`
- `useEffect(() => { fetch().then(...).then(() => setLoading(false)) }, [])` without error path
- `finally { setLoading(false) }` after `location.href = …` on an action that must not run twice: cite UX-003

**Correct pattern**: `try { await ...; } catch (e) { setError(e); } finally { setLoading(false); }`. If a newer request can abort this one, the newer one is still loading: `finally { if (!signal.aborted) setLoading(false); }`. If the state stays set because the page is left, clear it on `pageshow` when `event.persisted` is true: Back can show the page as it was, with a dead button.

**Quick-fix hint**: ask of each pending state what clears it after a success, after a failure and after Back.

---

### IS-003: Disabled buttons must communicate why

**Severity**: MINOR
**Rationale**: A button that's disabled with no explanation forces the user to guess the precondition. Disabled-state alone violates recognition-over-recall (HEU-NN6).
**Source**: https://design-system.service.gov.uk/components/button/ ("Disabled buttons have poor contrast and can confuse some users, so avoid them if possible.")

**The rule**: when a button is disabled, say why nearby: inline help text or a list of what is missing.

**Code patterns to flag**:
- `<button disabled={!isValid}>Save</button>` with no inline text explaining what's invalid
- Submit buttons disabled when form has empty required fields with no per-field error
- Action buttons disabled by permissions check with no "you need X to do this" message

**Correct pattern**: inline text next to the button, or `<button aria-disabled="true" aria-describedby="why">` whose handler does nothing. A `disabled` button cannot receive focus, so keyboard users never see a tooltip on it.

**Quick-fix hint**: a disabled button without explanation is a riddle. Solve it for the user.

---

### IS-004: Destructive button must require explicit confirmation (see UX-012)

Same rule as [UX-012](../ui-ux/feedback-confirmation.md); use and cite that one.

---

### IS-005: Focus state must be visible on all interactive controls (see A11Y-030)

Same rule as [A11Y-030](../accessibility/keyboard-focus.md); use and cite that one.
