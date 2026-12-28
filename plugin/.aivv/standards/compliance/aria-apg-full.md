# Compliance — ARIA APG widget patterns in full

Part of [.aivv/standards/compliance/](README.md) (COMP-APG-NN). Each rule describes one widget pattern of the ARIA Authoring Practices Guide (APG): roles, ARIA properties and keyboard interaction. [`accessibility/aria/apg-widgets.md`](../accessibility/aria/apg-widgets.md) (A11Y-045..060) covers the most common defects. This file adds widgets that are missing there (Carousel, Date Picker, Feed, Grid, Meter, Multi-thumb Slider, Spinbutton, Treegrid, Window Splitter) and more detail on some that are there; the See also line then names the A11Y rule.

**Source authority:** the ARIA Authoring Practices Guide at https://www.w3.org/WAI/ARIA/apg/patterns/ is W3C's informative guide: [it is not a standard and has no conformance model](https://www.w3.org/WAI/ARIA/apg/about/introduction/). What is required comes from WCAG, WAI-ARIA 1.2 and ARIA in HTML. A key or property that the pattern page calls optional or recommended is not a defect when it is missing.

**Severity convention:** these rules default to **MINOR**. Raise to MAJOR only when the deviation also fails a WCAG Level A or AA criterion (usually 2.1.1 or 4.1.2) or a MUST in WAI-ARIA 1.2 or ARIA in HTML, and cite that requirement.

---

### COMP-APG-01: Carousel — `aria-roledescription="carousel"` + rotation control + per-slide naming

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/carousel/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/carousel/ — "If the carousel has an auto-rotate feature, automatic slide rotation stops when any element in the carousel receives keyboard focus. It does not resume unless the user activates the rotation control."

**The rule**: Carousels (rotating image/content sliders) must wrap the carousel container in a `<section>` or `<div>` with `role="region"` (or `role="group"`) + `aria-roledescription="carousel"` + accessible name (`aria-labelledby` or `aria-label`). Each slide is a `<div role="group" aria-roledescription="slide">` with its own accessible name. Auto-rotating carousels must expose a rotation-control button (pause/play) as the first focusable element, and auto-rotation must pause on (a) keyboard focus entering the carousel AND (b) hover. Slide-picker controls (dots, thumbnails) implement either the Tabs pattern (per A11Y-057) or a grouped buttons pattern with `aria-disabled="true"` on the current-slide button.

**Code patterns to flag**:
- Carousel container is a `<div>` with no `aria-roledescription="carousel"` and no accessible name
- Slides are `<div>` blocks with no `role="group"` + `aria-roledescription="slide"` and no per-slide accessible name
- Auto-rotating carousel with no pause control (MAJOR: also fails WCAG 2.2.2 Level A when it runs for more than 5 seconds)
- Auto-rotation that does not stop when keyboard focus enters the carousel
- Slide-picker dots that are `<span>` / `<div>` with `onClick` handlers rather than `<button>` elements

**Correct pattern**:
```html
<section aria-roledescription="carousel" aria-label="Featured products">
  <!-- the label switches to "Start slide rotation"; no aria-pressed, because the label already gives the state -->
  <button type="button" id="rotation-toggle">Stop slide rotation</button>

  <!-- aria-live is "off" while the slides rotate and "polite" when they are stopped -->
  <div aria-live="off">
    <div role="group" aria-roledescription="slide" aria-label="1 of 3: Summer collection">
      <h3>Summer collection</h3>
      <p>…</p>
    </div>
    <div role="group" aria-roledescription="slide" aria-label="2 of 3: Fall preview" hidden>…</div>
    <div role="group" aria-roledescription="slide" aria-label="3 of 3: Winter gear" hidden>…</div>
  </div>

  <div role="group" aria-label="Slide controls">
    <button type="button" aria-disabled="true">Slide 1</button>
    <button type="button">Slide 2</button>
    <button type="button">Slide 3</button>
  </div>
</section>
```

**Quick-fix hint**: Replace generic `<div>` carousel containers with `<section aria-roledescription="carousel">`; add accessible name; wrap each slide in `<div role="group" aria-roledescription="slide">` with per-slide name; expose pause/play as a `<button>` first in tab order; pause auto-rotation on `focusin` AND `mouseenter`.

**See also**: **A11Y-057** (`accessibility/aria/apg-widgets.md`, "Tabs — `role='tablist'` + `role='tab'` + `role='tabpanel'` + roving tabindex") — when the carousel's slide-picker uses the tabbed-carousel variant, the Tabs pattern requirements apply directly; COMP-APG-01 references the Tabs pattern by composition. **A11Y-018** (`accessibility/interactive-elements.md`, "Do not use positive `tabindex` values") — the carousel's tab order should follow DOM order; positive tabindex on slide-picker controls violates A11Y-018 and breaks the APG-recommended sequence.

---

### COMP-APG-02: Checkbox (tri-state / mixed) — `role="checkbox"` + `aria-checked="mixed"` cycle

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/ — "Checking the overall checkbox checks all options in the group. Unchecking the overall checkbox will uncheck all options in the group." https://www.w3.org/TR/html-aria/ — "Authors MUST NOT use the aria-checked attribute on input type=checkbox elements."

**The rule**: A checkbox that controls a group shows three states, taken from its children: all checked, none checked, or mixed. Prefer a native checkbox: set the `indeterminate` DOM property and the browser exposes "mixed". Never add `aria-checked` to it. Only a custom `role="checkbox"` uses `aria-checked` with `"true"`, `"false"` or `"mixed"`. Space changes the state and with it all children; a third press may bring back the earlier mix. A "select all" box that has no mixed state at all is UX-044.

**Code patterns to flag**:
- `indeterminate` written as an HTML attribute or JSX prop (no effect: set the DOM property)
- `aria-checked` on `<input type="checkbox">` (forbidden by ARIA in HTML, and browsers ignore it)
- Custom tri-state checkbox whose `aria-checked` is never `"mixed"`
- Parent checkbox whose state does not update when child checkboxes change

**Correct pattern**:
```jsx
function SelectAllCheckbox({ allChecked, someChecked, onToggleAll }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.indeterminate = someChecked && !allChecked;
  }, [allChecked, someChecked]);
  return (
    <label>
      <input ref={ref} type="checkbox" checked={allChecked} onChange={onToggleAll} /> Select all
    </label>
  );
}
```

**Quick-fix hint**: Compute the state from the children and update it when they change. Native `<input>`: set the `indeterminate` DOM property and no ARIA. Custom checkbox: set `aria-checked` and handle Space.

**See also**: **A11Y-054** (`accessibility/aria/apg-widgets.md`, "Radio Group — `<fieldset><legend>` or `role='radiogroup'` with name") — analogous group-control pattern; COMP-APG-02 covers the checkbox-group case (independent multi-select) where Radio Group is the mutually-exclusive case. **A11Y-029** (`accessibility/aria/fundamentals.md`, "Use `disabled` on native controls; `aria-disabled` only when needed") — when individual child checkboxes are conditionally disabled, use the native `disabled` attribute per A11Y-029; the parent's state must ignore disabled children or include them per the group's documented semantics.

---

### COMP-APG-03: Combobox — `role="combobox"` + `aria-expanded` + `aria-activedescendant` + popup `role="listbox"`

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/ — Down Arrow: "If the popup is available, moves focus into the popup." Escape: "Dismisses the popup if it is visible."

**The rule**: Comboboxes (typeahead inputs with a filtered popup) follow the whole pattern: the input element carries `role="combobox"` + `aria-controls="<popup-id>"` + `aria-expanded` (boolean reflecting popup-visible state) + `aria-autocomplete` (`"none"`, `"list"`, `"both"` or `"inline"`; the default is `"none"`) + `aria-activedescendant` (id of the currently-focused popup option). The popup is `role="listbox"`, or `role="grid"` / `role="tree"` / `role="dialog"` for complex variants, which `aria-haspopup` must then name. Each listbox item is a `role="option"` with `aria-selected="true"` on the focused item. DOM focus stays on the input, except with a dialog popup. Keyboard: ArrowDown moves into the popup; ArrowUp/Down move between options; Enter selects + closes; Escape closes without selecting; printable chars filter (when editable). Home/End are optional and may move the text cursor instead.

**Code patterns to flag**:
- Combobox popup items as `<li>` or `<div>` with no `role="option"` and no `aria-selected` state-tracking
- Typing filters the list, but `aria-autocomplete` is missing
- Grid, tree or dialog popup without the matching `aria-haspopup` value (`aria-haspopup="listbox"` is the default: redundant, not wrong)
- Missing `aria-activedescendant` — popup item appears visually highlighted but AT cannot determine the focused option

**Correct pattern**:
```jsx
<div>
  <label htmlFor="city-input" id="city-label">City</label>
  <input
    id="city-input"
    role="combobox"
    aria-controls="city-popup"
    aria-expanded={popupOpen}
    aria-autocomplete="list"
    aria-activedescendant={popupOpen ? `city-opt-${activeIdx}` : undefined}
    value={query}
    onChange={(e) => { setQuery(e.target.value); openPopup(); }}
    onKeyDown={handleKey} /* Down/Up/Enter/Esc */
  />

  {popupOpen && (
    <ul id="city-popup" role="listbox" aria-labelledby="city-label">
      {filtered.map((city, i) => (
        <li
          key={city.id}
          id={`city-opt-${i}`}
          role="option"
          aria-selected={i === activeIdx}
          onClick={() => commitSelection(city)}
        >
          {city.name}
        </li>
      ))}
    </ul>
  )}
</div>
```

**Quick-fix hint**: For typeahead inputs, ensure the input is `role="combobox"` (HTML `<input>` does not get the role by default); add `aria-controls` pointing at the popup; toggle `aria-expanded`; set `aria-autocomplete` when typing filters the list; track the focused option via `aria-activedescendant` rather than moving DOM focus. Popup items must be `role="option"` with `aria-selected` reflecting the current focus.

**See also**: **A11Y-048** (`accessibility/aria/apg-widgets.md`, "Combobox — input + popup with full ARIA pattern") — the most common combobox defects (missing role, missing `aria-expanded`); COMP-APG-03 adds what is left when those basics are present. **A11Y-051** (same file, "Listbox — `role='listbox'` + `role='option'` + `aria-selected`") — a listbox popup follows A11Y-051.

---

### COMP-APG-04: Feed — `role="feed"` + `aria-busy` + per-article `aria-posinset` / `aria-setsize`

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/feed/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/feed/ — "it is extremely important that aria-busy is set to false when the operation is complete or the changes may not become visible to some assistive technology users."

**The rule**: Infinite-scroll lists / lazy-loaded article feeds must declare `role="feed"` on the container with `aria-labelledby` or `aria-label`. Each article is `role="article"` with its own accessible name (`aria-labelledby`), `aria-posinset` (1-indexed position), and `aria-setsize` (total article count, or `-1` when count is unknown). When one update takes several DOM operations, the feed sets `aria-busy="true"` and must reset to `false` once they are done. The APG recommends these keys "or a similar interface": Page Down/Up to navigate between articles, Ctrl+End/Home to exit the feed in either direction. Articles SHOULD use `aria-describedby` to point at primary content for AT preview.

**Code patterns to flag**:
- Twitter/Mastodon-style infinite-scroll feed implemented as `<ul>` / `<div>` with no `role="feed"` and no per-article structure
- `aria-busy="true"` that is never set back to `false`
- Articles without `aria-posinset` / `aria-setsize` (AT cannot announce "Article 5 of 200")

**Correct pattern**:
```jsx
<section role="feed" aria-labelledby="feed-title" aria-busy={loading}>
  <h2 id="feed-title">Recent posts</h2>
  {articles.map((article, i) => (
    <article
      key={article.id}
      aria-posinset={i + 1}
      aria-setsize={totalCount ?? -1}
      aria-labelledby={`post-${article.id}-title`}
      aria-describedby={`post-${article.id}-excerpt`}
      tabIndex={0}
      onKeyDown={handleFeedKey} /* PageDown/PageUp/Ctrl+End/Ctrl+Home */
    >
      <h3 id={`post-${article.id}-title`}>{article.title}</h3>
      <p id={`post-${article.id}-excerpt`}>{article.excerpt}</p>
    </article>
  ))}
</section>
```

**Quick-fix hint**: For infinite-scroll lists, declare `role="feed"` on the container with an accessible name; wrap each item in `<article aria-posinset aria-setsize aria-labelledby>`; set `aria-busy` back to `false` after each update; consider the Page Down / Page Up / Ctrl+End / Ctrl+Home keys. Use `aria-setsize="-1"` when total count is unknown (e.g., open-ended infinite feed).

**See also**: **A11Y-007** (`accessibility/semantic-structure.md`, "Use list elements for list content") — when a feed is a *finite* enumerable list (not infinite-scroll), A11Y-007's `<ul>` / `<ol>` patterns apply instead; COMP-APG-04 governs the infinite-scroll / progressive-load case where list semantics don't fit. **A11Y-028** (`accessibility/aria/fundamentals.md`, "`role='alert'` / `role='status'` / `aria-live` must be present before content changes") — `aria-busy` announces nothing. If people need to hear that articles are loading, use a status message.

---

### COMP-APG-05: Grid — `role="grid"` + cell navigation keyboard model + `aria-rowindex` / `aria-colindex` for virtual grids

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/grid/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/grid/ — F2: "If the cell contains editable content, places focus in an input field, such as a textbox. A subsequent press of F2 restores grid navigation functions."

**The rule**: UX-038 (`ui-ux/tables-pagination.md`) says when a table has to be a grid, and UX-039 (same file) gives its keyboard model; use and cite those for that. This rule adds two things. **Cell editing**: Enter or F2 starts editing a cell and suspends grid navigation; Escape goes back to it. **Rows or columns that are not all in the DOM** (virtualized or loaded while scrolling): `aria-rowcount` / `aria-colcount` give the full size, and `aria-rowindex` / `aria-colindex` give the position in the full data set, not in the DOM. These four attributes work on a `<table>` too, so virtualization alone is no reason for a grid.

**Code patterns to flag**:
- Virtualized grid or table (`react-window`, `ag-grid`, `tanstack-table` in headless mode) that renders only visible rows without `aria-rowcount` / `aria-rowindex` reflecting the full dataset position
- Cell-edit mode that `Enter` and `F2` do not start, or that `Escape` does not leave

**Correct pattern**:
```jsx
<div role="grid" aria-label="Order data" aria-rowcount={totalRows} aria-colcount={5}>
  <div role="row" aria-rowindex={1}>
    <div role="columnheader" aria-colindex={1}>Order ID</div>
    <div role="columnheader" aria-colindex={2}>Customer</div>
    <div role="columnheader" aria-colindex={3}>Date</div>
    <div role="columnheader" aria-colindex={4}>Total</div>
    <div role="columnheader" aria-colindex={5}>Status</div>
  </div>
  {visibleRows.map((row, i) => (
    <div key={row.id} role="row" aria-rowindex={row.absoluteIndex}>
      {row.cells.map((cell, j) => (
        <div
          key={j}
          role="gridcell"
          aria-colindex={j + 1}
          tabIndex={isFocused(row, j) ? 0 : -1}
          onKeyDown={handleGridKey} /* arrows, Home/End, Ctrl+Home/End, PageUp/Down, Enter/F2, Esc */
        >
          {cell}
        </div>
      ))}
    </div>
  ))}
</div>
```

**Quick-fix hint**: Set `aria-rowindex` / `aria-colindex` from the position in the full data set, and `aria-rowcount` / `aria-colcount` from its size. Wire Enter / F2 and Escape around cell editing.

**See also**: **A11Y-008** (`accessibility/semantic-structure.md`, "Tabular data must use `<table>` with header cells") — for tables whose cells do not take focus, sort and row buttons included. **A11Y-018** (`accessibility/interactive-elements.md`, "Do not use positive `tabindex` values") — grid implementation uses roving-tabindex (one cell `tabIndex={0}`, rest `tabIndex={-1}`); positive tabindex breaks the grid's tab-as-single-stop semantics and violates A11Y-018.

---

### COMP-APG-06: Spinbutton — `role="spinbutton"` + `aria-valuemin/max/now` + arrow-key step

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/spinbutton/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/spinbutton/ — "The spinbutton element has the aria-valuenow property set to a decimal value representing the current value of the spinbutton." "Home: If the spinbutton has a minimum value, sets the value to its minimum."

**The rule**: Custom numeric input widgets that step a value via arrow keys (NOT `<input type="number">` which gets `spinbutton` role automatically from the UA) must declare `role="spinbutton"` on the focusable element, with `aria-valuenow` (decimal current value), `aria-valuemin` / `aria-valuemax` (bounds when defined), and optionally `aria-valuetext` when the numeric value needs friendly translation (e.g., `aria-valuenow="2" aria-valuetext="Tuesday"`). Required keyboard: Up/Down arrows step by 1; Page Up/Page Down step by larger increments (optional but conventional); Home/End jump to bounds (when defined). `aria-invalid="true"` when the entered value falls outside the bounds.

**Code patterns to flag**:
- Custom date / time / quantity / rating stepper whose value sits neither in a native `<input>` nor in an element with `role="spinbutton"` and `aria-valuenow`
- Spinbutton missing `aria-valuemin` / `aria-valuemax` when the widget has documented bounds (AT cannot announce "minimum reached")
- Day-of-week / month-name spinbutton with `aria-valuenow="2"` but no `aria-valuetext="Tuesday"` (AT announces "2" not "Tuesday")
- Custom spinbutton that does NOT respond to Up/Down arrow keys (must do so per APG)

**Correct pattern**:
```jsx
function DayOfWeekSpinner({ value, onChange, min = 0, max = 6 }) {
  const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
  return (
    <div
      role="spinbutton"
      tabIndex={0}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuetext={days[value]}
      aria-label="Day of week"
      onKeyDown={(e) => {
        let next;
        if (e.key === "ArrowUp") next = Math.min(max, value + 1);
        else if (e.key === "ArrowDown") next = Math.max(min, value - 1);
        else if (e.key === "Home") next = min;
        else if (e.key === "End") next = max;
        else return;
        e.preventDefault(); // or the page scrolls too
        onChange(next);
      }}
    >
      {days[value]}
    </div>
  );
}
```

**Quick-fix hint**: Prefer native `<input type="number">` (UA provides `spinbutton` role + arrow-key behavior for free). For non-numeric stepped widgets (days of week, months, brightness levels), build the spinbutton manually: `role="spinbutton"` + `aria-valuenow` + `aria-valuetext` for friendly value names + the canonical keyboard model.

**See also**: **A11Y-055** (`accessibility/aria/apg-widgets.md`, "Slider — `role='slider'` + `aria-valuemin/max/now` + `aria-valuetext` where needed") — Slider is the sibling range-input pattern (continuous value across a 2D track); Spinbutton is the discrete-step variant (Up/Down arrows step by 1, no draggable thumb). When the UI affords both keyboard step + draggable thumb, use Slider; when the value is keyboard-only-step (typical numeric inputs, date components), use Spinbutton.

---

### COMP-APG-07: Date Picker Dialog — text input + button trigger + dialog with `role="grid"` calendar + full keyboard model

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/ — `aria-selected`: "Only set on the cell containing the currently selected date; no other cells have aria-selected specified."

**The rule**: Date pickers composed as text input + "Choose date" button + popup calendar dialog follow the APG example. The trigger button opens a modal dialog with an accessible name (A11Y-049). Inside the dialog, the calendar is a `role="grid"` on a `<table>` (so cells inherit implicit `gridcell` from `<td>`) with `aria-labelledby` pointing at a month/year heading. Selected date carries `aria-selected="true"` (only one cell). Today may carry `aria-current="date"` for visual + AT distinguishability. Keyboard: arrow keys step by day (Up/Down by week, Left/Right by day); Page Up/Page Down step by month preserving same day-of-month; Shift+Page Up/Page Down step by year; Home/End jump to start/end of current week; Enter/Space select + close + update input; Esc closes without selection. Roving tabindex applies (one cell `tabindex="0"`, rest `tabindex="-1"`). On dialog close, focus returns to the trigger button (per A11Y-049 dialog requirement).

**Code patterns to flag**:
- Calendar with `<div>` cells, no `role="grid"` and no arrow-key cell navigation
- Dialog that is not modal, has no accessible name or does not return focus to the trigger: report under A11Y-049
- Calendar grid without `aria-labelledby` pointing at the month/year title
- Only the input is focusable; selecting a date requires mouse (no keyboard path to navigate or select)
- Selected date communicated only via CSS class (`.selected`) with no `aria-selected="true"`

**Correct pattern**:
```html
<label for="departure">Departure date</label>
<input id="departure" type="text" aria-describedby="departure-format">
<span id="departure-format">Year-month-day, for example 2026-04-24</span>
<button type="button" id="departure-trigger" aria-haspopup="dialog">Choose date</button>

<!-- opened with showModal(): focus trap, Esc and focus return come from the browser -->
<dialog id="departure-dialog" aria-labelledby="dlg-title">
  <h2 id="dlg-title">Choose departure date</h2>
  <div>
    <button type="button" aria-label="Previous month">‹</button>
    <span id="month-year-title">April 2026</span>
    <button type="button" aria-label="Next month">›</button>
  </div>
  <table role="grid" aria-labelledby="month-year-title">
    <thead>
      <tr>
        <th scope="col" abbr="Sunday">Su</th>
        <th scope="col" abbr="Monday">Mo</th>
        <!-- … -->
      </tr>
    </thead>
    <tbody>
      <tr>
        <td role="gridcell" tabindex="-1" aria-current="date">23</td>
        <td role="gridcell" tabindex="0" aria-selected="true">24</td>
        <!-- arrows / Page Up / Page Down / Home / End / Enter / Esc wired -->
      </tr>
    </tbody>
  </table>
</dialog>
```

**Quick-fix hint**: For simple date entry, native `<input type="date">` may be enough. Otherwise follow the APG example: text input + button trigger + modal dialog (A11Y-049) + `<table role="grid">` with the date-grid keys. Prefer mature libraries (react-aria, @mui/x-date-pickers) over hand-rolling.

**See also**: **A11Y-049** (`accessibility/aria/apg-widgets.md`, "Dialog (Modal) — focus trap + initial focus + Esc + return focus") — the date-picker dialog composes the Dialog pattern; A11Y-049's focus-trap + initial-focus + Esc + return-focus requirements apply directly. **COMP-APG-05** (this file, "Grid — `role='grid'` + cell navigation keyboard model + `aria-rowindex` / `aria-colindex` for virtual grids") — the calendar inside the date-picker dialog IS a grid; UX-039's arrow-key cell navigation applies (date-picker extends with month-step / year-step via Page Up/Down + Shift+Page Up/Down).

---

### COMP-APG-08: Slider (Multi-thumb) — each thumb is `role="slider"` with independent valuenow + mutually-constrained min/max

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/slider-multithumb/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/slider-multithumb/ — "When the range (e.g. minimum and/or maximum value) of another slider is dependent on the current value of a slider, the values of aria-valuemin or aria-valuemax of the dependent sliders are updated when the value changes." "The tab order remains constant regardless of thumb value and visual position within the slider."

**The rule**: Multi-thumb sliders (price-range, time-range, salary-range filters) place each thumb in the page tab sequence with its own `role="slider"` + `aria-valuenow` + `aria-valuemin` + `aria-valuemax` + `aria-label` (e.g., "Minimum price" / "Maximum price"). When thumbs constrain each other (the min-thumb cannot exceed the max-thumb's value), the dependent thumb's `aria-valuemin` / `aria-valuemax` must update reactively. The keyboard model per thumb matches the single-thumb Slider pattern (A11Y-055). Critically: the **tab order remains constant regardless of thumb value and visual position** — if the min-thumb is dragged past the max-thumb, the DOM/tab order does NOT swap (only the value semantics do).

**Code patterns to flag**:
- Price-range slider with one `role="slider"` container and two visual thumbs but no per-thumb `role="slider"` + `aria-valuenow`
- Multi-thumb slider where `aria-valuemax` on the min-thumb does not reactively decrease when max-thumb decreases (or `aria-valuemin` on max-thumb does not reactively increase when min-thumb increases)
- Tab order that swaps when thumbs cross (violates the constant-tab-order requirement — when min-thumb is dragged above max-thumb in value, the DOM order must remain the same; only the values invert)
- Both thumbs share the same `aria-label` (no distinguishing "Minimum" / "Maximum" semantics)
- Both thumbs in a single SVG `<rect>` element with no individual focusable elements (no keyboard path)

**Correct pattern**:
```jsx
function PriceRangeSlider({ min, max, value, onChange }) {
  return (
    <div className="range-slider">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Minimum price"
        aria-valuemin={min}
        aria-valuemax={value.max}     /* dependent on max-thumb */
        aria-valuenow={value.min}
        aria-valuetext={`$${value.min}`}
        onKeyDown={(e) => handleMinKey(e, value, onChange)}
      />
      <div
        role="slider"
        tabIndex={0}
        aria-label="Maximum price"
        aria-valuemin={value.min}     /* dependent on min-thumb */
        aria-valuemax={max}
        aria-valuenow={value.max}
        aria-valuetext={`$${value.max}`}
        onKeyDown={(e) => handleMaxKey(e, value, onChange)}
      />
    </div>
  );
}
```

**Quick-fix hint**: For range sliders, render two separate focusable elements (one per thumb), each with `role="slider"` + per-thumb `aria-valuenow` + `aria-label` distinguishing them ("Minimum price" / "Maximum price"). When thumbs constrain each other, update `aria-valuemin` / `aria-valuemax` on the dependent thumb reactively. Keep DOM/tab order constant — when thumbs cross visually, the values invert but the DOM does not reorder.

**See also**: **A11Y-055** (`accessibility/aria/apg-widgets.md`, "Slider — `role='slider'` + `aria-valuemin/max/now` + `aria-valuetext` where needed") — A11Y-055 covers the single-thumb baseline; COMP-APG-08 extends to the multi-thumb compositional case with mutual min/max constraints + constant-tab-order requirement. **COMP-APG-06** (this file, "Spinbutton — `role='spinbutton'` + `aria-valuemin/max/now` + arrow-key step") — Spinbutton is the discrete-step variant; multi-thumb sliders are continuous-range (typically with draggable thumbs). When two discrete-step values constrain each other, COMP-APG-06 + reactive valuemin/valuemax may compose instead of multi-thumb slider.

---

### COMP-APG-09: Treegrid — `role="treegrid"` + `aria-expanded` on parent rows + `aria-level` + cell navigation with expand/collapse

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/ — Right Arrow: "If focus is on a collapsed row, expands the row." Left Arrow: "If focus is on an expanded row, collapses the row. If focus is on a collapsed row or on a row that does not have child rows, focus does not move."

**The rule**: Treegrids (hierarchical tabular data — file managers, employee org charts, threaded conversations with sub-rows) compose Grid (UX-039, COMP-APG-05) with Tree expand/collapse semantics. Container is `role="treegrid"`; each row is `role="row"` with `aria-level` reflecting depth (1-indexed), `aria-posinset` (position among siblings at the same level), and `aria-setsize` (total siblings at the same level). Parent rows (rows with children) carry `aria-expanded="true"` / `"false"` (on the row or on a cell in it) reflecting the expanded state. Cells are `role="gridcell"` / `"columnheader"` / `"rowheader"`; every row and cell can take focus or contains something that can. Keyboard when rows take focus: Right Arrow expands a collapsed row, Left Arrow collapses an expanded one. When only cells take focus: Enter on the first cell expands or collapses its row. Down/Up move between visible rows. Single-select treegrids use `aria-selected` on the selected row; multi-select adds `aria-multiselectable="true"` on the container.

**Code patterns to flag**:
- File-manager / org-chart / threaded-comment UI built as nested `<ul>` / `<li>` (this is a Tree, not Treegrid — use only when no tabular columns)
- Hierarchical `<table>` rendering parent + child rows without `role="treegrid"` and without `aria-expanded` on the parent row or a cell in it
- No key that expands and collapses a row (Right / Left Arrow when rows take focus, Enter on the first cell when only cells do)
- Missing `aria-level` (AT cannot announce the depth)
- Row-selection state communicated only via CSS class without `aria-selected`

**Correct pattern**:
```html
<table role="treegrid" aria-label="Project files" aria-multiselectable="true">
  <thead>
    <tr role="row">
      <th role="columnheader">Name</th>
      <th role="columnheader">Size</th>
      <th role="columnheader">Modified</th>
    </tr>
  </thead>
  <tbody>
    <tr role="row" tabindex="0" aria-level="1" aria-posinset="1" aria-setsize="2" aria-expanded="true" aria-selected="false">
      <th scope="row">📁 src/</th>
      <td role="gridcell">—</td>
      <td role="gridcell">2026-05-13</td>
    </tr>
    <tr role="row" tabindex="-1" aria-level="2" aria-posinset="1" aria-setsize="3" aria-selected="false">
      <th scope="row">📄 index.ts</th>
      <td role="gridcell">2.4 KB</td>
      <td role="gridcell">2026-05-13</td>
    </tr>
    <!-- … -->
  </tbody>
</table>
```

**Quick-fix hint**: For hierarchical tabular data, use `role="treegrid"` (NOT plain `role="grid"` + ad-hoc nesting). Every parent row needs `aria-expanded`; every row needs `aria-level` + `aria-posinset` + `aria-setsize`. Wire Right Arrow to expand, then move into the cells, and Left Arrow to collapse. Prefer libraries with treegrid support (ag-grid, react-aria) over hand-rolled implementations.

**See also**: **COMP-APG-05** (this file, "Grid — `role='grid'` + cell navigation keyboard model + `aria-rowindex` / `aria-colindex` for virtual grids") — Treegrid composes Grid + Tree semantics; UX-039's cell navigation applies, and COMP-APG-09 extends with expand/collapse via Right/Left Arrow + hierarchical `aria-level`. **A11Y-060** (`accessibility/aria/apg-widgets.md`, "Tree View — `role='tree'` + `role='treeitem'` + `aria-expanded` / `aria-level`") — Tree is the non-tabular hierarchical pattern (single column of items with expand/collapse); Treegrid extends Tree with multi-column tabular cells. When a hierarchy has no tabular columns, use Tree (A11Y-060); when it has tabular cells, use Treegrid (COMP-APG-09).

---

### COMP-APG-10: Meter — `role="meter"` + `aria-valuenow/min/max` for static measurement (NOT progress)

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/meter/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/meter/ — "The meter should not be used to indicate progress, such as loading or percent completion of a task. To communicate progress, use the progressbar role instead."

**The rule**: Meters (static measurements within a bounded range — battery level, disk usage, score, rating-out-of-5) must use `role="meter"` (or the native HTML `<meter>` element which the UA maps to the role) with `aria-valuenow` between `aria-valuemin` and `aria-valuemax`, plus accessible name (`aria-labelledby` or `aria-label`). Optional `aria-valuetext` provides a friendly translation when the numeric value alone is insufficient (e.g., `aria-valuenow="0.5" aria-valuetext="50% (6 hours) remaining"`). Critically: meter is for **static** measurements only — operation-in-progress indicators (loading bars, upload progress) must use `role="progressbar"` instead. Meters also require meaningful bounds; values without a maximum (e.g., world population, cumulative views) should not use meter role.

**Code patterns to flag**:
- Loading spinner / upload progress bar with `role="meter"` (wrong role — should be `progressbar`)
- Battery, disk-usage or star-rating graphic with neither the value as text ("5 out of 7") nor `role="meter"` with its `aria-value*` properties
- Unbounded counter (e.g., "1,234,567 views") rendered as meter — meter requires meaningful bounds; use plain text
- Meter without an accessible name (nothing says what is measured)

**Correct pattern**:
```html
<!-- Native HTML meter — preferred when visual styling allows -->
<label for="storage-meter">Storage used</label>
<meter id="storage-meter" value="0.62" min="0" max="1" low="0.3" high="0.8" optimum="0.5">62%</meter>

<!-- Custom meter when native styling is insufficient -->
<div role="meter"
     aria-label="Battery"
     aria-valuenow="0.18"
     aria-valuemin="0"
     aria-valuemax="1"
     aria-valuetext="18% — 42 minutes remaining">
  <div class="bar" style="width: 18%"></div>
</div>
```

**Quick-fix hint**: For static measurements, use native `<meter>` (UA renders + applies `role="meter"` automatically) — gives accessible defaults. For operation-in-progress, use `role="progressbar"` (different pattern). Always provide an accessible name + bounded min/max. Add `aria-valuetext` when the percentage alone is not user-friendly (battery level, score-out-of-N).

**See also**: **A11Y-028** (`accessibility/aria/fundamentals.md`, "`role='alert'` / `role='status'` / `aria-live` must be present before content changes") — for unbounded dynamic values (view counts, real-time scores) that don't fit the meter pattern's "meaningful maximum" requirement, use plain text; add a live region per A11Y-028 only when people need to hear every change.

---

### COMP-APG-11: Window Splitter — `role="separator"` + `aria-controls` + arrow-key resize + Enter to collapse/restore

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/ — Enter: "If the primary pane is not collapsed, collapses the pane. If the pane is collapsed, restores the splitter to its previous position."

**The rule**: Resizable-pane dividers (IDE sidebars, two-column resizable layouts, code-editor split views) must use `role="separator"` on the focusable divider element with `aria-valuenow` (current position as decimal), `aria-valuemin` (position giving primary pane its min size), `aria-valuemax` (position giving primary pane its max size), `aria-controls` referencing the primary pane's id, and a name that matches the primary pane's. A vertical splitter also needs `aria-orientation="vertical"`, because `separator` is horizontal by default. Keyboard: Left/Right arrows resize a vertical splitter; Up/Down arrows resize a horizontal splitter; Home/End (optional) jump to bounds; **Enter toggles** — if pane is expanded, Enter collapses; if pane is collapsed, Enter restores to the previous position. A separate "Hide sidebar" button does the same job.

**Code patterns to flag**:
- VS Code-style resizable sidebar built as `<div onMouseDown>` with no `role="separator"` and no keyboard support
- Splitter without `aria-controls` referencing the resized pane (AT cannot identify what the splitter controls)
- Splitter that resizes via drag-only with no arrow-key handler
- Vertical splitter without `aria-orientation="vertical"`
- Multiple splitters on a page sharing the same `aria-label` (no distinguishing context — "Sidebar" vs "Outline")

**Correct pattern**:
```jsx
<div className="layout">
  <div id="sidebar" className="pane">…</div>

  <div
    role="separator"
    tabIndex={0}
    aria-orientation="vertical"
    aria-controls="sidebar"
    aria-label="Sidebar"
    aria-valuenow={percent}
    aria-valuemin={0} /* 0 = collapsed */
    aria-valuemax={80}
    onKeyDown={(e) => {
      if (e.key === "ArrowLeft") setPercent(Math.max(0, percent - 1));
      else if (e.key === "ArrowRight") setPercent(Math.min(80, percent + 1));
      else if (e.key === "Home") setPercent(0);
      else if (e.key === "End") setPercent(80);
      else if (e.key === "Enter") percent > 0 ? collapse() : restore();
      else return;
      e.preventDefault(); // or the page scrolls too
    }}
  />

  <div id="content" className="pane">…</div>
</div>
```

**Quick-fix hint**: For draggable pane separators, add `role="separator"` + `tabindex="0"` + `aria-orientation` + `aria-controls` pointing at the primary pane + `aria-valuemin/max/now` + arrow-key handlers + Enter-toggle for collapse/restore. Mature libraries like `react-resizable-panels` implement the pattern correctly.

**See also**: **A11Y-018** (`accessibility/interactive-elements.md`, "Do not use positive `tabindex` values") — the splitter element gets `tabindex="0"` to enter the tab sequence; nested controls inside the resized panes follow DOM order without positive tabindex. **A11Y-029** (`accessibility/aria/fundamentals.md`, "Use `disabled` on native controls; `aria-disabled` only when needed") — when a pane is collapsed, the splitter remains focusable (so Enter can restore it); do NOT set `aria-disabled="true"` on the splitter in collapsed state, only update `aria-valuenow` to reflect the collapsed position.

---

### COMP-APG-12: Tabs (full keyboard model) — automatic-vs-manual activation choice + full keyboard set

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/ — "It is recommended that tabs activate automatically when they receive focus as long as their associated tab panels are displayed without noticeable latency."

**The rule**: Tabs use either **automatic activation** (arrow keys move focus AND activate the focused tab — recommended when panel content is already loaded) or **manual activation** (arrow keys move focus only; Enter/Space activates — for panels that load on demand, where every arrow press would otherwise start a load). Keyboard: Left/Right (horizontal tabs) or Up/Down (vertical tabs, `aria-orientation="vertical"`) move focus among tabs with wrap-around at ends; Home / End are optional. ARIA: `aria-selected="true"` on the active tab (`"false"` on others); `aria-controls` on each tab referencing its panel's id; `aria-labelledby` on each panel referencing its tab's id. A panel that does not start with something focusable gets `tabindex="0"`.

**Code patterns to flag**:
- Arrow keys that change the active tab but do not move focus to it
- Async-loaded tab panels paired with automatic activation (every arrow press triggers a fetch + flicker — should be manual)
- Preloaded tab panels paired with manual activation (extra keystrokes per tab; the APG recommends automatic) — POLISH
- Arrow keys that do NOT wrap at the ends of the tablist (Right at last tab should focus the first)
- `aria-selected` not updating on tab activation (automatic) or on Enter/Space (manual)

**Correct pattern**:
```jsx
function Tabs({ tabs, label, mode = "auto" }) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef([]);

  function handleKey(e) {
    const current = tabRefs.current.indexOf(e.target);
    let next;
    if (e.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return; // Enter and Space already click the focused <button>
    e.preventDefault();
    tabRefs.current[next].focus();
    if (mode === "auto") setActive(next);
  }

  return (
    <>
      <div role="tablist" aria-label={label} onKeyDown={handleKey}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => { tabRefs.current[i] = el; }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={i === active}
            aria-controls={`panel-${t.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`panel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          tabIndex={0}
          hidden={i !== active}
        >
          {t.content}
        </div>
      ))}
    </>
  );
}
```

**Quick-fix hint**: Choose automatic activation when panel content is already loaded; choose manual when activating a tab starts a load. Call `focus()` on the new tab at each arrow press. `aria-selected` must reflect the active tab (not just the focused tab in manual mode).

**See also**: **A11Y-057** (`accessibility/aria/apg-widgets.md`, "Tabs — `role='tablist'` + `role='tab'` + `role='tabpanel'` + roving tabindex") — A11Y-057 covers missing roles, roving tabindex and arrow keys; COMP-APG-12 adds the choice between automatic and manual activation and wrap-around at the ends.

---

### COMP-APG-13: Listbox (multi-select with virtual focus) — `aria-multiselectable` + `aria-activedescendant` + range-extending keyboard model

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/listbox/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/listbox/ — "The `listbox` role supports the aria-activedescendant property, which provides an alternative to moving DOM focus among `option` elements when implementing keyboard navigation."

**The rule**: A multi-select listbox shows two things: which option has focus and which options are selected. For focus, either move DOM focus to the option (roving tabindex), or keep DOM focus on the listbox and point `aria-activedescendant` at the option's id (virtual focus). Both are allowed; pick one. For selection, set `aria-multiselectable="true"` on the listbox and `aria-selected="true"|"false"` on each option. Keyboard: Up/Down move the focus and **Space toggles** the focused option. Shift+Up/Down (move and toggle), Shift+Space (select a range) and Ctrl+A are optional. In the APG's alternative model, where plain arrow keys reset the selection, Ctrl+Space toggles instead.

**Code patterns to flag**:
- Arrow keys that only move a highlight: no DOM focus on the option and no `aria-activedescendant`
- No key that toggles the focused option (Space, or Ctrl+Space in the alternative model)

**Correct pattern**:
```jsx
function MultiSelectListbox({ options, selectedIds, onChange, label }) {
  const [activeIdx, setActiveIdx] = useState(0);

  function toggle(id) {
    onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  }

  function handleKey(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = Math.max(0, Math.min(options.length - 1, activeIdx + step));
      if (e.shiftKey && next !== activeIdx) toggle(options[next].id); // optional
      setActiveIdx(next);
    } else if (e.key === " ") {
      toggle(options[activeIdx].id);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") { // optional
      onChange(selectedIds.length === options.length ? [] : options.map((o) => o.id));
    } else return;
    e.preventDefault();
  }

  return (
    <div
      role="listbox"
      aria-multiselectable="true"
      aria-label={label}
      aria-activedescendant={`opt-${options[activeIdx].id}`}
      tabIndex={0}
      onKeyDown={handleKey}
    >
      {options.map((opt, i) => (
        <div
          key={opt.id}
          id={`opt-${opt.id}`}
          role="option"
          aria-selected={selectedIds.includes(opt.id)}
          className={i === activeIdx ? "focused" : undefined} /* the browser draws no focus ring here */
          onClick={() => { setActiveIdx(i); toggle(opt.id); }}
        >
          {opt.label}
        </div>
      ))}
    </div>
  );
}
```

**Quick-fix hint**: With virtual focus, keep DOM focus on the listbox, update `aria-activedescendant` to the focused option's id and draw the focus style yourself. Wire Up/Down and Space; add the Shift and Ctrl+A keys if you want them.

**See also**: **A11Y-051** (`accessibility/aria/apg-widgets.md`, "Listbox — `role='listbox'` + `role='option'` + `aria-selected`") — A11Y-051 covers roles, `aria-selected` and a missing `aria-multiselectable`; COMP-APG-13 adds focus and keyboard in a multi-select listbox. **A11Y-018** (`accessibility/interactive-elements.md`, "Do not use positive `tabindex` values") — virtual-focus listbox keeps `tabIndex={0}` on the listbox container; options have NO tabindex (they are not in the DOM tab sequence at all — they are addressed only via aria-activedescendant). Positive tabindex on options breaks the virtual-focus pattern.

---

### COMP-APG-14: Dialog (Modal) — initial-focus selection rule + return-focus exceptions

**Severity**: MINOR
**APG**: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/ — "When a dialog opens, focus moves to an element inside the dialog." "When a dialog closes, focus returns to the element that invoked the dialog unless either: The invoking element no longer exists." or another element is a more logical next step in the workflow.

**The rule**: Extends A11Y-049 (focus trap, Esc, focus return) with the APG's advice on **where focus starts**: (a) **Complex content** (lists, tables, multi-paragraph content) — set `tabindex="-1"` on a static element at content start (typically the dialog title) and focus IT, enabling AT users to read structure before encountering action buttons; (b) **Large content** that scrolls — focus a static element near the top (title or first paragraph with `tabindex="-1"`) to prevent scrolling the beginning out of view; (c) **Destructive actions** — focus the LEAST destructive option (typically Cancel) rather than the most likely action — protects users from accidental Enter-key activation; (d) **Information-only dialogs** — focus the most frequently used element (OK / Close button). Return-focus exception: focus may shift forward to a logically subsequent workflow step IF the dialog's task directly transitions to that step (e.g., "Sign in" dialog completing → focus moves to the now-revealed account dashboard's main content, not back to the "Sign in" link that's no longer visible).

**Code patterns to flag**:
- Confirmation dialog ("Delete account?") with autofocus on the destructive "Delete" button (focus Cancel instead)
- Multi-paragraph informational dialog with autofocus on the OK button at the bottom — sighted users can scan; AT/screen-reader users skip the content entirely (focus the dialog title with `tabindex="-1"` instead so screen reader announces title first)
- Large scrollable dialog with autofocus on the last/bottom action — visual focus jumps to bottom, scrolling content past the top before user can read
- Form dialog where return-focus brings user back to a stale invoking element that was removed by the form submit — focus is "lost" to document body; need to advance focus to the logical-next workflow step instead

**Correct pattern**:
```jsx
// showModal() gives the focus trap, the inert page, Esc and focus return; <dialog open> gives none of them
function useModal(open) {
  const ref = useRef(null);
  useEffect(() => {
    if (open && !ref.current.open) ref.current.showModal();
    if (!open && ref.current.open) ref.current.close();
  }, [open]);
  return ref;
}

function ConfirmDeleteDialog({ open, onCancel, onConfirm }) {
  const ref = useModal(open);
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-desc"
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
    >
      <h2 id="confirm-title">Delete account?</h2>
      <p id="confirm-desc">This action cannot be undone.</p>
      {/* the least destructive button comes first, so it gets focus */}
      <button type="button" onClick={onCancel}>Cancel</button>
      <button type="button" onClick={onConfirm}>Delete forever</button>
    </dialog>
  );
}

function InformationalDialog({ open, title, body, onClose }) {
  const ref = useModal(open);
  const titleRef = useRef(null);
  // complex content: focus the title, so that reading starts at the top
  useEffect(() => { if (open) titleRef.current.focus(); }, [open]);
  return (
    <dialog ref={ref} aria-labelledby="info-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2 id="info-title" ref={titleRef} tabIndex={-1}>{title}</h2>
      <div>{body}</div>
      <button type="button" onClick={onClose}>Close</button>
    </dialog>
  );
}
```

**Quick-fix hint**: Choose initial focus by dialog purpose: (a) complex/large content → focus title with `tabindex="-1"`; (b) destructive action → focus Cancel; (c) info-only → focus the primary close/OK button. For return-focus, default to the invoking element; advance to the logical next-step ONLY when the invoking element no longer exists or the workflow's next step is now the page's primary content.

**See also**: **A11Y-049** (`accessibility/aria/apg-widgets.md`, "Dialog (Modal) — focus trap + initial focus + Esc + return focus") — A11Y-049 flags missing focus management; COMP-APG-14 flags focus that starts in the wrong place (e.g., autofocus on a destructive action button).

---

### COMP-APG-15: Table (interactive sorting) — `aria-sort` on `columnheader` + grid-role when interactivity dominates (see UX-037)

Same rule as [UX-037](../ui-ux/tables-pagination.md); use and cite that one. UX-038 in the same file says when a table has to be a grid.