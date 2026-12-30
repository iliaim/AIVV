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

### UX-016: Provide a skip-link to main content (see A11Y-005)

Same rule as [A11Y-005](../accessibility/semantic-structure.md); use and cite that one.

---

### UX-017: Use `<a>` for navigation and `<button>` for actions (see A11Y-015)

Same rule as [A11Y-015](../accessibility/interactive-elements.md); use and cite that one.
