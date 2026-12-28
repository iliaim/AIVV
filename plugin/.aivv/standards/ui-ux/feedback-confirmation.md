# UI/UX — Feedback & Confirmation

Part of [.aivv/standards/ui-ux/](README.md) (UX-012..014).

### UX-012: Destructive actions need confirmation or a reliable undo

**Severity**: CRITICAL
**Rationale**: One-click delete without confirmation or undo causes irreversible data loss; the user cannot recover.
**Source**: https://www.nngroup.com/articles/confirmation-dialog/

**The rule**: An action that destroys data, spends money or reaches a wide audience (delete, remove, pay, publish to everyone) either (a) opens a confirmation that names the target and the consequence (MC-026), or (b) can be reversed: an undo toast (UX-013), a trash folder or version history. When it cannot be reversed, (a) is required.

**Code patterns to flag**:
- `<button onClick={() => deleteItem(id)}>Delete</button>` with no confirmation and no way back
- Bulk delete that does not say how many items ("Delete 47 items?")
- Account deletion with neither a typed confirmation nor a password check

**Correct pattern**:
```jsx
<ConfirmDialog
  title={`Delete "${project.name}"?`}
  description="This permanently removes all 23 tasks. This cannot be undone."
  confirmLabel="Delete project"
  onConfirm={() => deleteProject(project.id)} />
```

**Quick-fix hint**: For each destructive verb, ask how the user gets the data back after a misclick.

---

### UX-013: Toast and snackbar notifications must stay long enough to read and be announced

**Severity**: MAJOR
**Rationale**: A toast that vanishes in two seconds is missed by slow readers and by anyone looking elsewhere. Without a live region, screen-reader users never hear it.
**Source**: https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html, https://www.sarasoueidan.com/blog/accessible-notifications-with-aria-live-regions-part-1/

**The rule**: A success or information toast may time out after at least 5 seconds (a rule of thumb, not a WCAG number) if the same information can be found elsewhere. Errors (A11Y-035), and messages the user did not trigger but may have to act on, stay until dismissed. An Undo toast may time out only if the user can also undo elsewhere (trash, history) or extend the time. The toast container is a live region: `role="status"`, or `role="alert"` for errors. A close button is good practice (MC-034), not a WCAG requirement.

**Code patterns to flag**:
- `setTimeout(() => dismiss(), 2000)` on a toast
- Toast container with no `role` / `aria-live`
- Error toast with a finite `duration`
- Undo, or any other information, that exists only in a toast that times out

**Correct pattern**:
```jsx
// Success: may time out
<div role="status">Project saved</div>

// Error: stays until dismissed
toast({ variant: "destructive", duration: Infinity, ... });
<div role="alert">We couldn't save the project. Try again.</div>
```

**Quick-fix hint**: 5 seconds or more for information, `duration: Infinity` for errors, and a second way to undo.

---

### UX-014: Modal dialogs must trap focus, close on Escape, and restore focus on close

**Severity**: MAJOR
**Rationale**: Keyboard users get stranded when focus leaks out of a modal; no Escape key means they can't exit.
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/

**The rule**: Modals use `role="dialog" aria-modal="true"` with `aria-labelledby`, trap Tab/Shift+Tab focus inside the dialog, close on Escape, and return focus to the trigger element on close.

**Code patterns to flag**:
- `<div className="modal">` with no `role`, `aria-modal`, or focus management
- Close handler wired only to the X button (no Escape key handler)
- No stored reference to the triggering element to restore focus

**Correct pattern**: Use a vetted primitive (native `<dialog>`, Radix/Headless UI, etc.) that implements the APG pattern.

**Quick-fix hint**: Prefer `<dialog>` element or an audited headless-UI primitive over hand-rolled modals.

**See also**: **VVT-067** (`visual-verification-triggers/component-composition.md`) — runtime-verification trigger when code authors HTML `<dialog>` + `.showModal()` or imperative `.show()` API; this rule defines the UX-discipline policy (focus trap + Esc + focus restore), VVT-067 flags the runtime verification when the native primitive is adopted. **A11Y-049** (`accessibility/aria/apg-widgets.md`, "Dialog (Modal) — focus trap + initial focus + Esc + return focus") — the WCAG/APG compliance authority sibling to this UX-discipline rule.
