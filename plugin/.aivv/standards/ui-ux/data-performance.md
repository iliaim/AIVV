# UI/UX — Data UX & Performance-UX

Part of [.aivv/standards/ui-ux/](README.md) (UX-022..026).

### UX-022: Filter / sort / pagination state persists in the URL

**Severity**: MINOR
**Rationale**: If the state lives only in memory, users lose their view on reload, cannot share it, and the back button skips over their changes.
**Source**: https://blog.logrocket.com/url-state-usesearchparams/

**The rule**: On a page that people share, bookmark or come back to (search results, reports, main lists), filters, sort order, page and tabs are in query params or route segments, and the page reads them on load. A small filter inside a dialog or a widget does not need this.

**Code patterns to flag**:
- `const [filter, setFilter] = useState()` driving such a list, with no URL sync
- A list that opens a detail page and has lost its filter when the user comes back
- A "Share this view" feature that can't reconstruct the view from the URL (MAJOR)

**Correct pattern**:
```jsx
const [params, setParams] = useSearchParams();
const status = params.get("status") ?? "all";
```

**Quick-fix hint**: Move filter/sort/page state to `useSearchParams` (or equivalent); read from URL, write via `setSearchParams`.

---

### UX-023: Never lazy-load the LCP / above-the-fold image

**Severity**: MAJOR
**Rationale**: `loading="lazy"` on the first image delays LCP. In web.dev's test, loading the first images normally made LCP 14% to 18% faster on pages that start with images.
**Source**: https://web.dev/articles/lcp-lazy-loading, https://web.dev/articles/fetch-priority

**The rule**: Above-the-fold critical images use `loading="eager"` (or no `loading` attr) and, for the LCP candidate, `fetchpriority="high"`. Only below-the-fold images use `loading="lazy"`.

**Code patterns to flag**:
- `<img loading="lazy">` on the hero / first-screen image
- Every `<img>` getting `loading="lazy"` via blanket lint/codemod
- LCP image with `fetchpriority="low"` or `loading="lazy"`

**Correct pattern**:
```html
<img src="/hero.jpg" fetchpriority="high" alt="…" />
<img src="/thumb.jpg" loading="lazy" alt="…" />
```

**Quick-fix hint**: Reserve `loading="lazy"` for off-screen images; add `fetchpriority="high"` to the LCP image.

**See also**: **VVT-051** (`visual-verification-triggers/assets.md`) — runtime-verification trigger for `loading="lazy"` / `loading="eager"` changes, including viewport-position, CLS, JS-disabled, and browser-threshold behavior. **VVT-052** (same file) — runtime-verification trigger for `decoding` / `fetchpriority` hints, including resource-waterfall and LCP attribution checks.

---

### UX-024: Images require meaningful `alt` text (or `alt=""` if decorative)

**Severity**: MAJOR
**Rationale**: Missing alt causes screen readers to announce the filename; missing `alt=""` on decorative images pollutes the SR experience.
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#authoring_meaningful_alternate_descriptions

**The rule**: Every `<img>` carries an `alt` attribute. Decorative images use `alt=""`. Content images describe the content / function.

**Code patterns to flag**:
- `<img src="logo.png">` with no `alt`
- `<img alt="image">` / `alt="photo"` / `alt={filename}`
- Icon-only buttons where the icon is `<img>` with no alt and no accessible button label

**Correct pattern**:
```jsx
<img src="/team.jpg" alt="Four engineers reviewing a whiteboard diagram" />
<img src="/divider.svg" alt="" />
```

**Quick-fix hint**: If the image conveys meaning, describe it; if not, `alt=""`.

---

### UX-025: Use a "Load more" button over pure infinite scroll for task-oriented lists

**Severity**: MINOR
**Rationale**: Pure infinite scroll hijacks scroll position, makes the footer unreachable, and loses users' place on back-navigation.
**Source**: https://www.nngroup.com/articles/infinite-scrolling-tips/

**The rule**: For lists where users hunt for specific items or need footer access, prefer paginated or "Load more" patterns. Pure infinite scroll is acceptable for discovery feeds only.

**Code patterns to flag**:
- `IntersectionObserver`-driven auto-pagination on a search results / task list page
- No restore of scroll position after back-navigation from a detail page
- Footer rendered once below a list that grows infinitely (unreachable)

**Correct pattern**:
```jsx
{hasMore && <button onClick={loadMore}>Load more</button>}
```

**Quick-fix hint**: Reach for "Load more" by default; justify pure infinite scroll case-by-case.

---

### UX-026: Responsive tables use an overflow container, card layout, or priority columns — not silent clipping

**Severity**: MAJOR
**Rationale**: On a phone a wide table is cut off or makes the whole page scroll sideways. A table with a few short columns fits and needs nothing.
**Source**: https://css-tricks.com/under-engineered-responsive-tables/

**The rule**: A table with many or wide columns has either (a) a wrapping overflow container (`overflow-x: auto`, focusable with role="region"), (b) a mobile card-view breakpoint, or (c) a priority-columns strategy.

**Code patterns to flag**:
- A `<table>` with many or wide columns, no wrapping `div` and no styles for small screens
- `table { overflow-x: auto }` (wrong element; belongs on a wrapper)
- Wrapping div has overflow but no `tabindex="0"` / `role="region"` / aria label

**Correct pattern**:
```html
<div role="region" aria-labelledby="tbl-caption" tabindex="0" style="overflow-x:auto">
  <table aria-labelledby="tbl-caption">…</table>
</div>
```

**Quick-fix hint**: Wrap the table and make the wrapper keyboard-scrollable and labeled.
