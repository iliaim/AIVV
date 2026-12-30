# UI/UX — Feedback & Confirmation

Part of [.aivv/standards/ui-ux/](README.md) (UX-012..014).

### UX-012: Destructive actions need confirmation or a reliable undo

**Severity**: CRITICAL; MAJOR when little is lost
**Rationale**: One slip and the data or the money is gone.
**Source**: https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html (WCAG 3.3.4, Level AA), https://www.nngroup.com/articles/confirmation-dialog/

**The rule**: An action that destroys data, spends money or reaches a wide audience (delete, pay, publish to everyone) needs one of these:
- a confirmation before it happens (for one that only asks "Are you sure?" cite MC-026)
- a way back: an undo toast (UX-013), a trash folder or version history
- for an order or a form, a page that shows what will be sent and lets the user change it before the last button

Nothing is destroyed when the user can put it back in a moment, such as an item in a cart, a filter or a row that is not saved yet. A question there only teaches people to click it away.

**Code patterns to flag**:
- `<button onClick={() => deleteItem(id)}>Delete</button>` with no confirmation and no way back
- One click that sends to all contacts or subscribers
- An order that is placed without showing what is ordered and what it costs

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

**The rule**: A success or information toast may time out after at least 5 seconds (a rule of thumb, not a WCAG number) if the same information can be found elsewhere. Errors that are shown nowhere else (A11Y-035), and messages the user did not trigger but may have to act on, stay until dismissed. An Undo toast may time out only if the user can also undo elsewhere (trash, history) or extend the time. The toast container is a live region: `role="status"`, or `role="alert"` for errors. A close button is good practice (MC-034), not a WCAG requirement.

**Code patterns to flag**:
- `setTimeout(() => dismiss(), 2000)` on a toast
- Toast container with no `role` / `aria-live`
- For an error toast that disappears cite A11Y-035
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

### UX-014: Modal dialogs must trap focus, close on Escape, and restore focus on close (see A11Y-049)

Same rule as [A11Y-049](../accessibility/aria/apg-widgets.md); use and cite that one.
