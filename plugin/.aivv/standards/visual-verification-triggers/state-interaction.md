# State, Interaction and Forms (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-014: New or modified form validation logic

**When**: a schema (zod, yup, joi), a check in `onSubmit` or `onBlur`, an error text, `aria-invalid` or `aria-describedby` is new or changed.

**Look at**:
- Send the form empty: each error stands at its field, and the focus goes to the first wrong one
- A screen reader reads the error with its field
- The error text has a contrast of 4.5:1

### VVT-015: Loading, skeleton, or pending-state implementation

**When**: `isLoading`, `isPending`, `isFetching`, a skeleton, a spinner or `aria-busy` is new or changed. For `<Suspense>` use VVT-043.

**Look at**:
- On a slow network, the skeleton is as large as the content, so that nothing jumps (layout shift, CLS)
- With an answer in less than 200 ms, it does not flash
- A screen reader says that something loads
- With reduced motion, the shimmer stands still

### VVT-016: Error boundary or error-state UI added or modified

**When**: `componentDidCatch`, an `ErrorBoundary`, an error page such as `error.tsx` or the part shown after a failure is new or changed.

**Look at**, after causing the error:
- It looks right on a phone and on a desktop
- "Try again" and "Back" work, also by keyboard
- The focus is on the error, so that a screen reader reads it

### VVT-017: Focus management code

**When**: `.focus()`, `autoFocus`, `aria-activedescendant`, `focus-trap-react` or `@radix-ui/react-focus-scope` is new or changed. For `tabindex` use VVT-029.

**Look at**, with the keyboard only:
- Tab goes through the page in reading order and never stops at something invisible
- In a dialog, Tab and Shift+Tab stay inside. After closing, the focus is back where it was
- One always sees where the focus is

### VVT-018: Keyboard event handler additions

**When**: `onKeyDown`, `onKeyUp`, `onKeyPress`, `addEventListener('keydown')`, react-hotkeys or mousetrap is new.

**Look at**:
- The keyboard shortcut does not replace one of the browser or the system, such as Ctrl+S or Cmd+K, unless that is meant
- Typing text does not trigger it. In Japanese or Chinese input (IME), Enter only confirms a word and does not send the form
- People can find it: a hint, a menu, a help page

### VVT-019: Dialog, modal, popover, or tooltip behavior change

**When**: the props or the behavior of a dialog, drawer, popover or tooltip change, for example from Radix or Headless UI, or with `role="dialog"` or `role="alertdialog"`. For `<dialog>` use VVT-067, for the `popover` attribute VVT-039.

**Look at**:
- Escape closes it, and so does an outside click if that is meant
- Behind a modal, the page does not scroll (scroll lock), and neither mouse nor Tab reaches it

### VVT-047: CSS `:user-valid` / `:user-invalid` pseudo-class additions

**When**: one of these is new or changed.

**Look at**:
- On load, and after leaving a field untouched, nothing is marked as wrong
- After leaving a field with a wrong value it is marked, and after sending, every wrong field is
- While correcting, the mark goes away with the key that makes the value right
- A screen reader says it too. These styles do not do that, `aria-invalid` does

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/:user-valid

### VVT-055: HTML `inputmode` attribute additions or changes

**When**: `inputmode` is new or changed.

**Look at**, on a real iPhone and a real Android phone:
- The on-screen keyboard fits: digits for `numeric`, a dial pad for `tel`, `@` for `email`
- Letters can still be pasted into a field for numbers, or typed on a hardware keyboard. The form then reports them
- With `none` no keyboard appears, and the project's own keys work

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/inputmode

### VVT-056: HTML `enterkeyhint` attribute additions or changes

**When**: `enterkeyhint` is new or changed.

**Look at**, on a real iPhone and a real Android phone:
- The Enter key of the on-screen keyboard has the right label, also with the phone in another language
- The key does what the label says. The attribute changes only the label: `next` moves nothing by itself
- In a `<textarea>` with `send`, one can still start a new line

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/enterkeyhint

### VVT-059: HTML `autocomplete` token-list attribute additions or changes

**When**: `autocomplete` is new or changed on a field or a form.

**Look at**:
- Autofill in Chrome, Safari and Firefox, on a phone and with a password manager puts each value into the right field, and keeps shipping and billing apart
- After autofill, the form takes the values, and no old error stays
- With `off`: browsers and password managers often fill in a login all the same
- In Firefox, a reload keeps what was checked or disabled before, except with `off`

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/autocomplete

### VVT-063: CSS `:focus-visible` pseudo-class additions or changes

**When**: `:focus-visible` is new or changed, `:focus` is replaced, or `outline: none` is new.

**Look at**:
- Tab through the page: each control shows a focus ring, with 3:1 on every background where it stands
- A click or tap on a button shows no ring. A text field shows one, which is normal
- After a script moved the focus, such as into a dialog opened by keyboard, the ring is there

**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/:focus-visible

### VVT-064: HTML `<details>` / `<summary>` element additions or changes

**When**: `<details>`, `<summary>`, `open`, `name`, `::details-content` or a style for them, such as `list-style: none`, is new or changed.

**Look at**:
- The triangle in Chrome, Safari and Firefox: one, not two and not none
- Enter and Space open and close it once, and the focus ring is visible
- A screen reader says whether it is open
- It starts closed if that is meant: `open="false"` is open
- With the same `name`, only one stays open

**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/details
