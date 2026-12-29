# UI/UX — Search inputs, filter grouping & status messages

Part of [.aivv/standards/ui-ux/](README.md). Patterns for search inputs, filter checkbox grouping, tri-state select-all, and live-announced result counts (MDN, ARIA APG, WCAG 4.1.3, W3C WAI forms tutorials). Each rule cites a verified authoritative source.

**Scope discipline (peer-overlap deferrals):** combobox / autocomplete / typeahead semantics live in **A11Y-048** (`accessibility/aria/apg-widgets.md`); debounce timing for search-as-you-type lives in **HEU-LUX-doherty** (`ux-heuristics/laws-of-ux/timing-perception.md`); empty filter-results microcopy lives in **MC-023** (`microcopy/empty-states.md`); URL state for filter/sort/pagination lives in **UX-022** (`ui-ux/data-performance.md`). Rules here cover *complementary* concerns: search-input landmarking, filter-group labelling, tri-state select-all semantics, and result-count live-announcement under WCAG 4.1.3.

### UX-042: Search inputs are wrapped in `<search>` (or `<form role="search">`) with a descriptive accessible name

**Severity**: POLISH
**Rationale**: Many screen-reader users jump from landmark to landmark. A search landmark takes them to the search at once; without it they still find the field.
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/search ("The `<search>` element defines a `search` landmark. This removes the need for adding `role=search` to a `<form>` element"), https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/examples/search.html ("If a page includes more than one `search` landmark, each should have a unique label")

**The rule**: The search of a page or a site stands in `<search>` (all browsers since October 2023), or in `<form role="search">` where older ones matter. If there is more than one, each has a name that says what it searches: "Search the docs".

**Code patterns to flag**:
- The search field of a site or a page in neither of the two
- Two search landmarks with the same name, or with none

For a search field whose only label is a placeholder cite UX-002.

**Correct pattern**:
```html
<search aria-label="Search documentation">
  <form action="/search">
    <label for="q">Search</label>
    <input id="q" type="search" name="q" />
    <button type="submit">Search</button>
  </form>
</search>
```

**Quick-fix hint**: Wrap the search `<form>` in `<search>`.

---

### UX-043: Result counts after a filter / search / sort change are announced via `role="status"` (WCAG 4.1.3 Status Messages, AA)

**Severity**: MAJOR
**Rationale**: After a filter or search updates the list of results, sighted users perceive the change immediately ("now showing 12 results, was 47"). Keyboard / AT users who issued the filter from a checkbox or sort dropdown often do not receive equivalent feedback unless the result-count region is a live region — the page silently re-renders and the user has no signal that anything changed. WCAG 4.1.3 Status Messages (Level AA) mandates this kind of status be programmatically determined without receiving focus. `role="status"` carries implicit `aria-live="polite"` and `aria-atomic="true"` — designed exactly for non-urgent advisory information like result counts. `role="alert"` is too aggressive (interrupts current activity); `role="log"` is for sequential additions (chat / log streams), not updated counts.
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/status-messages.html (WebFetch-verified 2026-05-12 + IV&V re-verified: WCAG 4.1.3 example list for search-status messages — `"Searching..."`, `"18 results returned"`, `"No results returned"` are listed verbatim as Status Message examples; conformance: "status messages can be programmatically determined through role or properties such that they can be presented to the user by assistive technologies without receiving focus"; allowed roles: `role="status"`, `role="alert"`, `role="log"`) + https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/status_role (WebFetch-verified 2026-05-12: "Elements with the role `status` have an implicit `aria-live` value of `polite`"; "implicit `aria-atomic` value of `true`"; "a type of live region providing advisory information that is not important enough to justify an alert"; "Do not give focus to the status when its content updates")

**The rule**: A region surfacing the count or summary of filtered / searched results uses `role="status"` (or a native element with the equivalent live-region behavior such as `<output>`). The element must exist in the DOM at page load (live regions cannot be added at the same time their first message appears — the AT polls only pre-existing live regions). The element MUST NOT receive focus when its content updates.

**Code patterns to flag**:
- `<div>Showing {count} results</div>` rendered conditionally — no live-region role; AT users get no announcement
- `<p role="alert">{count} results</p>` for routine filter changes — aggressive interruption; misuse of `alert` for advisory info (cf. A11Y-046)
- `aria-live="polite"` added programmatically AFTER the count first updates — the region must pre-exist before its first content change
- `tabIndex` set on the result-count region (causes focus shift — violates WCAG 4.1.3 "without receiving focus")
- `aria-live="assertive"` on result counts — should be polite for advisory info

**Correct pattern**:
```jsx
function ResultsList({ items, query }) {
  return (
    <>
      <p role="status">
        {items.length === 0
          ? `No results for "${query}"`
          : `${items.length} result${items.length === 1 ? "" : "s"} for "${query}"`}
      </p>
      <ul>
        {items.map(i => <li key={i.id}>{i.title}</li>)}
      </ul>
    </>
  );
}
```

**Quick-fix hint**: Add `role="status"` to the existing result-count line; never `role="alert"` for routine filter updates.

---

### UX-044: Tri-state "Select all" checkbox uses `aria-checked="mixed"` (or DOM `indeterminate`) when some-but-not-all rows are selected

**Severity**: MINOR. MAJOR when a custom checkbox has no `aria-checked` at all (WCAG 4.1.2, Level A)
**Rationale**: "Select all" can be off, on or partly on. If the box looks empty while some rows are selected, users miss what they are about to change.
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/examples/checkbox-mixed/, https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-checked ("The `mixed` value is not supported on `radio`, `menuitemradio`, or `switch`")

**The rule**: A checkbox that stands for a set of others shows three states: off when none is checked, on when all are, and mixed when some are. Mixed is `indeterminate = true` on a native checkbox and `aria-checked="mixed"` on a custom one. A click on the mixed box checks all or clears all; a third click may bring back the last mix ([APG](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/)). It never does nothing.

**Code patterns to flag**:
- "Select all" checkbox bound to `checked = allSelected`, with nothing for the mixed state
- `<input type="checkbox" checked={someSelected}>` for the box above: it looks as if all were selected
- Custom-rendered checkbox with no `aria-checked`
- `aria-checked="mixed"` on `role="radio"` or `role="switch"`: it counts as `false`

**Correct pattern**:
```jsx
function SelectAllCheckbox({ rows, selected, setSelected }) {
  const allSelected = rows.length > 0 && rows.every(r => selected.has(r.id));
  const someSelected = !allSelected && rows.some(r => selected.has(r.id));
  const ref = useRef(null);

  // React has no prop for indeterminate. useLayoutEffect sets it before the first paint.
  useLayoutEffect(() => {
    if (ref.current) ref.current.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <input
      type="checkbox"
      ref={ref}
      checked={allSelected}
      aria-label="Select all rows"
      onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map(r => r.id)))}
    />
  );
}
```

---

### UX-045: Filter-panel UX framing for grouped checkboxes — single-vs-multi-fieldset choice, visually-hidden-legend acceptability, facet labelling (defers to A11Y-010 for baseline semantics)

**Severity**: MINOR
**Rationale**: A11Y-010 asks for a group with a name around checkboxes that belong together. This rule says what a group is in a filter panel, so that people can tell one filter from the next.
**Source**: https://www.w3.org/WAI/tutorials/forms/grouping/, https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/fieldset

**The rule**: Each filter (color, size, brand) is its own group, named like the heading that people see. `<fieldset>` with `<legend>` and `role="group"` with `aria-labelledby` are equally good. The `<legend>` may be visually hidden when a visible heading says the same. A single checkbox needs no group.

**Code patterns to flag**:
- One group around the whole panel, with color, size and brand under one name
- A group whose name differs from the visible heading
- A hidden `<legend>` and no visible heading

**Correct pattern**:
```html
<fieldset>
  <legend>Color</legend>
  <label><input type="checkbox" name="color" value="red"> Red</label>
  <label><input type="checkbox" name="color" value="blue"> Blue</label>
</fieldset>

<h3 id="size-h">Size</h3>
<div role="group" aria-labelledby="size-h">
  <label><input type="checkbox" name="size" value="s"> Small</label>
  <label><input type="checkbox" name="size" value="m"> Medium</label>
</div>
```

---

### UX-046: Search inputs use `<input type="search">` rather than `type="text"` for native clear-button + browser search semantics

**Severity**: POLISH
**Rationale**: `type="search"` works like `type="text"` and adds what people expect from a search field: some browsers show a clear button (in Chrome, Esc clears it too), and phone keyboards can show a search key.
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input/search (WebFetch-verified 2026-05-12: "`<input>` elements of type `search` are text fields designed for the user to enter search queries into. These are functionally identical to `text` inputs, but may be styled differently by the user agent"; clear-button: "some browsers show a cross icon that can be clicked on to remove the search term instantly if desired, in Chrome this action is also triggered when pressing escape")

**The rule**: The input that captures a search query should be `<input type="search">`. The surrounding form should also be a `<search>` landmark per UX-042.

**Code patterns to flag**:
- `<input type="text" name="q" placeholder="Search…">` for the site / table / list search input
- Multiple search forms on one page where some use `type="search"` and others `type="text"` (inconsistency)

**Correct pattern**:
```html
<search aria-label="Search products">
  <form action="/products/search">
    <label for="q">Search</label>
    <input id="q" type="search" name="q" />
    <button type="submit">Search</button>
  </form>
</search>
```

**Quick-fix hint**: Change `type="text"` → `type="search"` on any input whose semantic purpose is search.

---

## See also (cross-references)

- **A11Y-008** (`accessibility/semantic-structure.md`) — `<table>` with `<th>` headers; the static-table baseline that data-list filter panels often render against (pairs with UX-022 / UX-045 in faceted-search UIs).
- **A11Y-010** (`accessibility/forms.md`) — a named group around radio buttons and checkboxes that belong together (WCAG 1.3.1 and 3.3.2, Level A).
- **A11Y-028** (`accessibility/aria/fundamentals.md`) — Live-region elements must exist BEFORE the first content change announces — owns the pre-existence requirement that UX-043's "Code patterns to flag" item 3 asserts. UX-043 layers the WCAG 4.1.3 filter-results mapping on top.
- **A11Y-074** (`accessibility/aria/sr-divergence.md`) — Don't override `role="status"` implicit `aria-live="polite"` with `aria-live="assertive"`. UX-043's "Code patterns to flag" item 5 references the same anti-pattern.
- **A11Y-048** (`accessibility/aria/apg-widgets.md`) — Combobox pattern; owns autocomplete / typeahead / inline-suggestion semantics for search inputs that surface suggestions. UX-042 is the landmark layer; A11Y-048 is the widget layer.
- **UX-002** (`ui-ux/forms.md`) — Do not use placeholder text as the only label. That includes search fields.
- **HEU-LUX-doherty** (`ux-heuristics/laws-of-ux/timing-perception.md`) — Doherty Threshold + debounced server calls (300–500 ms); pairs with UX-042 / UX-043 for search-as-you-type implementations.
- **HEU-LUX-millers** (`ux-heuristics/laws-of-ux/memory-cognition.md`) — group options by meaning (UX-045). It sets no limit on how many the user can see.
- **UX-022** (`ui-ux/data-performance.md`) — when filter, sort and page state belongs in the URL.
- **UX-025** (`ui-ux/data-performance.md`) — "Load more" over pure infinite scroll for task-oriented lists; complementary pagination pattern for filtered result lists.
- **UX-040** (`ui-ux/tables-pagination.md`) — `<nav aria-label="Pagination">` + `aria-current="page"`; sister landmark pattern to UX-042's `<search>`.
- **MC-023** (`microcopy/empty-states.md`) — Empty filter / search results microcopy; UX-043's no-results case ("No results for X") should follow MC-023's prose conventions ("show me how to recover, not just that nothing matched").
- **IS-002** (`interaction-states/buttons-ctas.md`) — Async-action button must clear loading state in `finally`; applies to "Search" / "Apply filters" submit buttons.
- **UX-008**, **UX-010**, **UX-011** (`ui-ux/state-handling.md`) — Loading, empty and error states; the result list needs all three.
