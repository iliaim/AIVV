# UI/UX — Navigation

Part of [.aivv/standards/ui-ux/](README.md) (UX-015..017).

### UX-015: Current page / section indicated with `aria-current`

**Severity**: MINOR
**Rationale**: Users who cannot tell where they are get lost. A purely visual active state leaves out screen-reader users.
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/, https://www.nngroup.com/articles/navigation-you-are-here/

**The rule**: The active nav item looks different and carries `aria-current="page"`, as does the final breadcrumb segment. React Router's `<NavLink>` sets `aria-current` itself.

**Code patterns to flag**:
- `<a className={isActive ? 'active' : ''}>` with no `aria-current`
- Nav items styled the same whatever the current route
- Breadcrumb last item styled as link, no `aria-current="page"`
- Deep pages of a multi-level site with no breadcrumbs

For the steps of a wizard or checkout cite A11Y-063.

**Correct pattern**:
```jsx
<a href={href} aria-current={isActive ? "page" : undefined}>Projects</a>
```

**Quick-fix hint**: Add `aria-current="page"` wherever you add an `.active` class.

---

### UX-016: Provide a skip-link to main content

**Severity**: as in A11Y-005: MINOR; MAJOR when the page also has no landmarks and no headings
**Rationale**: Keyboard users shouldn't Tab through dozens of nav links on every page load.
**Source**: https://webaim.org/techniques/skipnav/

**The rule**: The first focusable element in `<body>` is a "Skip to main content" link targeting `#main` (or similar). It may be visually hidden until focused, but must never be `display: none` / `hidden`.

**Code patterns to flag**:
- No `<a href="#main">` before the header
- Skip link hidden with `display: none` (removes from tab order)
- Target (`id="main"`) absent

**Correct pattern**:
```jsx
<a href="#main" className="skip-link">Skip to main content</a>
…
<main id="main" tabIndex={-1}>…</main>
```

**Quick-fix hint**: Use `position: absolute; left: -9999px;` with `:focus` reposition, never `display: none`.

---

### UX-017: Use `<a>` for navigation and `<button>` for actions (see A11Y-015)

Same rule as [A11Y-015](../accessibility/interactive-elements.md); use and cite that one.
