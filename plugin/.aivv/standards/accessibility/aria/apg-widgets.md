# Accessibility — ARIA APG widget patterns

Part of [.aivv/standards/accessibility/aria/](README.md) (A11Y-045..060). Each rule captures one ARIA [Authoring Practices Guide (APG)](https://www.w3.org/WAI/ARIA/apg/) widget pattern. Each rule links W3C's page of the pattern and covers what the code shows. Whether the keyboard really works [only a run shows](../README.md#only-a-run-shows).

Patterns were selected from the APG catalog by frequency in production codebases. Foundational rules referenced from each pattern live in [`fundamentals.md`](fundamentals.md) (A11Y-024..029).

### A11Y-045: Accordion — paired `<button aria-expanded>` + `aria-controls`

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/accordion/

**The rule**: Accordion sections must use a `<button>` trigger inside the heading carrying `aria-expanded` (true/false) and `aria-controls` referencing the panel's `id`. Panel `role="region"` + `aria-labelledby` is optional per APG and is best avoided when accordions have more than ~6 panels (to prevent landmark proliferation).

**Code patterns to flag**:
- `<div onClick>` toggling content without `<button>` or `role="button"`
- Heading wrapping the panel content rather than the trigger (`<h3><button>` is correct; `<button><h3>` is wrong)
- `aria-expanded` missing or stuck at one value
- `aria-controls` whose `id` is not on the page while the section is open. A closed panel need not be rendered

**Correct pattern**:
```html
<h3>
  <button aria-expanded="false" aria-controls="sect-1-panel" id="sect-1-trigger">
    Section 1
  </button>
</h3>
<!-- role="region" + aria-labelledby is optional per APG; avoid when >6 panels -->
<section id="sect-1-panel" hidden>…</section>
```

**Quick-fix hint**: Wire `aria-expanded` to open/closed state; `aria-controls` to panel id; `hidden` on the panel when closed.

**Runtime caveat**: keyboard semantics (Enter/Space toggle, optional Up/Down between section triggers) require runtime verification.

**See also**: **VVT-064** (`visual-verification-triggers/state-interaction.md`) — runtime-verification trigger when code uses native `<details>` `name` attribute for accordion-grouping (native equivalent of the ARIA-driven pattern this rule defines).

---

### A11Y-046: Alert — `role="alert"` for time-sensitive, transient announcements

**Severity**: MAJOR
**WCAG**: 4.1.3 Level AA
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/alert/

**The rule**: Use `role="alert"` ONLY for transient, time-sensitive notifications that need immediate AT announcement. The role implies `aria-live="assertive"` + `aria-atomic="true"` — it interrupts the current AT speech. Static / persistent content should NOT carry `role="alert"`. Keep an empty container in the page and put the message into it (A11Y-028).

**Code patterns to flag**:
- `role="alert"` on a stream of notifications (use `role="status"`). On a banner that is there when the page loads it does nothing (POLISH)
- The same alert text set again without emptying the container first (nothing changes, so nothing is announced)
- Multiple `role="alert"` regions firing rapidly — AT behavior varies across NVDA / JAWS / VoiceOver and announcements may be missed or queued unpredictably; design for one alert at a time
- An alert whose text changes with every keystroke or every second. A new render with the same text is silent

**Correct pattern**:
```jsx
<div role="alert">{showError ? "Could not save changes. Try again." : ""}</div>
<output>{saved ? "Saved." : ""}</output> {/* <output> is a status region */}
```

**Quick-fix hint**: Reserve `role="alert"` for true interruption-worthy events; use `role="status"` / `aria-live="polite"` for non-urgent feedback.

---

### A11Y-047: Alertdialog — `role="alertdialog"` requires name + describedby + focus trap

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.4.3 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/

**The rule**: Alert dialogs (confirmation prompts, destructive-action warnings) use `role="alertdialog"` with an accessible name (`aria-labelledby` or `aria-label`) AND `aria-describedby` referencing the alert message. Focus moves to the safest action button on open; the dialog traps focus; Esc closes; focus returns to the trigger.

**Code patterns to flag**:
- `role="alertdialog"` without `aria-labelledby` / `aria-label`
- `role="alertdialog"` without `aria-describedby` pointing at the warning message

For a missing focus trap, first focus, Esc or way back cite A11Y-049.

**Correct pattern**:
```html
<dialog id="confirm" role="alertdialog" aria-labelledby="dlg-title" aria-describedby="dlg-desc">
  <h2 id="dlg-title">Delete account?</h2>
  <p id="dlg-desc">This action cannot be undone.</p>
  <form method="dialog">
    <button value="cancel" autofocus>Cancel</button>
    <button value="delete">Delete</button>
  </form>
</dialog>
<script>
  const dialog = document.getElementById("confirm");
  dialog.returnValue = ""; // on every opening: by the HTML standard, Esc leaves the last answer in place
  dialog.showModal();
</script>
```

**Quick-fix hint**: Prefer native `<dialog>` with `showModal()`; add `aria-labelledby` + `aria-describedby`; initial focus on the safe default action.

**Runtime caveat**: only a test with the keyboard shows whether the focus stays inside and comes back after Esc.

**See also**: **VVT-067** (`visual-verification-triggers/component-composition.md`) — runtime-verification trigger when code authors HTML `<dialog>` + `.showModal()` for alertdialog patterns (destructive-confirmation flows); this rule defines the WCAG/APG alertdialog-specific policy (`role="alertdialog"` + `aria-describedby`), VVT-067 flags the runtime verification of focus + Esc + return-focus on the underlying `<dialog>` primitive.

---

### A11Y-048: Combobox — input + popup with full ARIA pattern

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/combobox/

**The rule**: Comboboxes (autocomplete inputs, select-search inputs) use `<input role="combobox">` carrying `aria-expanded`, `aria-controls` (popup id), `aria-autocomplete` (`list` / `both` / `inline` / `none`), and `aria-activedescendant` (current option id while navigating with arrows without moving DOM focus). The popup is a listbox, grid, tree or dialog; DOM focus moves into a dialog popup only.

**Code patterns to flag**:
- `<input>` with attached dropdown but no `role="combobox"` / `aria-expanded` / `aria-controls`
- Popup whose role is not `listbox`, `grid`, `tree` or `dialog`
- Arrow-key navigation that moves DOM focus into a listbox, grid or tree popup (vs setting `aria-activedescendant` on the input)
- `aria-autocomplete="none"`, or none at all, although typing filters the list
- No `aria-selected` on the currently-highlighted option

**Correct pattern**:
```html
<label for="city">City</label>
<input
  id="city"
  role="combobox"
  aria-expanded="true"
  aria-controls="city-listbox"
  aria-autocomplete="list"
  aria-activedescendant="city-3"
/>
<ul id="city-listbox" role="listbox" aria-label="Cities">
  <li id="city-1" role="option" aria-selected="false">Aalborg</li>
  <li id="city-3" role="option" aria-selected="true">Århus</li>
</ul>
```

**Quick-fix hint**: Match the canonical APG combobox pattern; prefer mature libraries (Downshift, react-aria, Headless UI) that implement full ARIA semantics correctly.

**Runtime caveat**: keyboard semantics (Down/Up to navigate, Enter to select, Esc to close+restore) require runtime verification.

**See also**: COMP-APG-03 (`compliance/aria-apg-full.md`) adds the `aria-autocomplete` variants, the keyboard and `aria-activedescendant`. VVT-073: a popup placed with CSS anchor positioning needs a look at its place and its keys in the browser.

---

### A11Y-049: Dialog (Modal) — focus trap + initial focus + Esc + return focus

**Severity**: MAJOR. CRITICAL when people cannot get into the dialog or out of it with the keyboard
**WCAG**: 2.4.3 Level A, 4.1.2 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/

**The rule**: Modal dialogs must (1) be a `<dialog>` opened with `showModal()`, or have `role="dialog"` and either `aria-modal="true"` or a page behind it that is `inert` or `aria-hidden`, (2) carry an accessible name (`aria-labelledby` or `aria-label`), (3) move focus to a sensible element on open, (4) trap focus inside the dialog while open, (5) close on Esc, (6) restore focus to the triggering element on close. `showModal()` takes care of (1) and (3) to (6); you still give the dialog a name and decide where focus starts.

**Code patterns to flag**:
- `<dialog open>` or `.show()` used as a modal: it is not modal, so Tab leaves it and Esc does nothing
- No `aria-labelledby` / `aria-label`
- Custom dialog without `aria-modal="true"`, and the page behind it is neither `inert` nor `aria-hidden`
- Custom dialog with neither `inert` on the page behind it nor a focus trap — Tab can escape
- Custom dialog with no initial focus, no Esc handler or no focus restore on close. If nothing else closes it, it is a keyboard trap

**Correct pattern**:
```html
<button type="button" id="edit">Edit profile</button>

<dialog id="edit-profile" aria-labelledby="dlg-title">
  <h2 id="dlg-title">Edit profile</h2>
  <form method="dialog">
    <label>Name <input name="name" autocomplete="name"></label>
    <button>Save</button>
  </form>
</dialog>

<script>
  const dialog = document.getElementById("edit-profile");
  document.getElementById("edit").addEventListener("click", () => dialog.showModal());
</script>
```

**Quick-fix hint**: Use native `<dialog>.showModal()` — it provides focus trap, inert backdrop, and Esc handling automatically. For React/Vue, use Radix / react-aria / Headless UI dialog primitives.

**Runtime caveat**: only a test with the keyboard shows whether the focus stays inside and comes back.

**See also**: COMP-APG-14 (`compliance/aria-apg-full.md`): which element gets the focus first, and when it does not go back to the button. COMP-APG-07: dialogs with a calendar. VVT-067: what to check in the browser with `<dialog>` and `.showModal()`.

---

### A11Y-050: Disclosure — `<button aria-expanded>` toggling a region

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/

**The rule**: Disclosure widgets (FAQ rows, "Show more" toggles, expandable settings) use a `<button>` with `aria-expanded` (required) — optionally `aria-controls` referencing the disclosed content's `id` (recommended, APG explicitly optional). Simpler than accordion (no heading wrapper, no peer-toggling semantics).

**Code patterns to flag**:
- `<div onClick>` or `<a onClick>` toggling visibility (use `<button>`)
- `aria-expanded` missing or hard-coded
- "Show more" link that becomes "Show less" without `aria-expanded` updating

**Correct pattern**:
```html
<button aria-expanded="false" aria-controls="more-detail">Show more</button>
<div id="more-detail" hidden>…</div>

<details>
  <summary>Show more</summary>
  …
</details>
```

**Quick-fix hint**: Prefer `<details>` / `<summary>` for simple disclosure; reach for custom only when styling makes native impossible.

**See also**: **VVT-064** (`visual-verification-triggers/state-interaction.md`) — runtime-verification trigger when code adopts the native `<details>` / `<summary>` disclosure widget; this rule defines the policy + recommends the native primitive, VVT-064 flags when code changes warrant runtime check (UA-default triangle rendering, `open` boolean semantics, keyboard interaction, AT announcement).

---

### A11Y-051: Listbox — `role="listbox"` + `role="option"` + `aria-selected`

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/listbox/

**The rule**: Custom listboxes (when native `<select>` won't do) use `role="listbox"` on the container and `role="option"` on each item. Single-select listboxes use `aria-selected="true"` on the current option; multi-select use `aria-multiselectable="true"` on the listbox and `aria-selected` on each option.

**Code patterns to flag**:
- Custom `<ul>` / `<div>` rendering options without `role="listbox"` / `role="option"`
- Selection state communicated only via CSS class (`.selected`) with no `aria-selected` or `aria-checked`
- Multi-select listbox missing `aria-multiselectable="true"`
- Options that only a click can choose: no arrow keys and no other way by keyboard (CRITICAL)
- `<select>` replaced by custom widget without complete APG semantics — prefer native `<select>` unless filtering is needed (in which case use combobox A11Y-048)

**Correct pattern**: prefer native `<select>` whenever possible. For custom listboxes, follow the APG single-select or multi-select template with full keyboard arrow navigation.

**Runtime caveat**: arrow navigation + Home/End + type-ahead require keyboard testing.

**See also**: COMP-APG-13 (`compliance/aria-apg-full.md`): focus and keyboard when several options can be chosen. COMP-APG-03: a listbox as the popup of a combobox.

---

### A11Y-052: Menu / Menubar — `role="menu"` + `role="menuitem"` + roving-tabindex

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/menubar/

**The rule**: `role="menu"` / `role="menubar"` is most appropriate for application-style menus offering actions/functions. Children are `role="menuitem"` (or `menuitemcheckbox` / `menuitemradio` for stateful items). Menus require keyboard navigation via roving-tabindex OR `aria-activedescendant` (both APG-sanctioned).

**Menu roles on site navigation**: MDN's [menu role reference](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/menu_role) explicitly recommends NOT using menu role for site navigation. The cited APG menubar page does publish a "Navigation Menubar Example" alongside the editor example as a recognized correct use case. Resolve by codebase preference: most production codebases follow MDN guidance (use `<nav>` + `<ul>` + `<a>` for site nav, no ARIA menu roles); APG-compliant site-nav menubars are also valid.

**Code patterns to flag**:
- `role="menu"` or `role="menuitem"` on site navigation without the arrow keys of a menu: people hear "menu", but its keys do nothing
- Items with `tabindex="-1"` and no arrow keys: the keyboard cannot reach them (CRITICAL). If all have `tabindex="0"` the menu works, but each item is a Tab stop (MINOR)
- Esc does not close the menu / restore focus to the trigger

**Correct pattern**: use menu/menubar for application menus (code-editor File/Edit/View bar; dropdown action menu). For site navigation, prefer `<nav>` + `<ul>` + `<a>` unless the codebase has explicit conventions to use menubar (rare but APG-valid).

**Quick-fix hint**: When in doubt, prefer `<nav>` + links over menu roles for site navigation; reach for menu/menubar when the UI is genuinely an application command surface. Use roving-tabindex OR `aria-activedescendant` — both APG-sanctioned.

**Runtime caveat**: keyboard semantics (arrows, Home, End, Esc, type-ahead) require runtime verification.

**See also**: **VVT-073** (`visual-verification-triggers/css-styling.md`, "CSS Anchor Positioning") — runtime-verification trigger when the menu / menubar surface migrates to native CSS Anchor Positioning for popup placement (replacing JS-positioned menus via Floating UI / Popper.js / Headless UI's positioning). Verify this rule's arrow / Home / End / Esc / type-ahead keyboard semantics still resolve correctly under the anchored layout — anchored popups can be clipped by ancestor `overflow: hidden` (VVT-009 territory) without explicit ancestor allowlisting.

---

### A11Y-053: Menu Button — `<button aria-haspopup aria-expanded aria-controls>`

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/

**The rule**: A button that opens an element with `role="menu"` must declare `aria-haspopup` (per APG menu-button: `menu` or `true`; WAI-ARIA 1.2 also accepts `listbox` / `tree` / `grid` / `dialog` for non-menu popups) and `aria-expanded` reflecting open state. `aria-controls` referencing the popup's `id` is optional per APG (recommended for clarity).

**Code patterns to flag**:
- A button that opens a `role="menu"`, without `aria-haspopup`. For a button that shows links or a panel cite A11Y-050: `aria-haspopup` would promise a menu that is not there
- `aria-expanded` missing (AT cannot announce open/closed state)
- `aria-controls` whose `id` is not on the page while the menu is open
- Click-only opening with no keyboard handler (real `<button>` activates via Enter/Space natively; `<div role="button">` requires manual wiring)

**Correct pattern**:
```html
<button aria-haspopup="menu" aria-expanded="false" aria-controls="actions-menu">
  Actions ▾
</button>
<ul id="actions-menu" role="menu" hidden>
  <li role="menuitem">Duplicate</li>
  …
</ul>
```

**Quick-fix hint**: Required: `aria-haspopup` + `aria-expanded` on the trigger; switch `aria-expanded` on open/close. `aria-controls` optional but recommended. Compose with Menu (A11Y-052) for the full dropdown pattern.

**See also**: VVT-073: a menu placed with CSS anchor positioning needs a look at its place and its keys in the browser.

---

### A11Y-054: Radio Group — a custom one needs `role="radiogroup"`, a name and arrow keys

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/radio/

**The rule**: Prefer native radio buttons; for the name of their group see A11Y-010. A custom group is `<div role="radiogroup" aria-labelledby="q1-title">` with `<div role="radio" aria-checked>` children. It is one Tab stop, and the arrow keys move between the options.

**Code patterns to flag**:
- Custom radio group without `role="radiogroup"` or accessible name
- Custom radio button without `role="radio"` or `aria-checked`
- Options with `tabindex="-1"` and no arrow keys: the keyboard cannot reach them (CRITICAL). If all have `tabindex="0"` the group works, but each option is a Tab stop (MINOR)

**Correct pattern**:
```html
<fieldset>
  <legend>Plan</legend>
  <label><input type="radio" name="plan" value="free"> Free</label>
  <label><input type="radio" name="plan" value="pro"> Pro</label>
</fieldset>
```

**Quick-fix hint**: Use `<input type="radio">`: it brings the arrow keys, and CSS can give it any look.

**See also**: COMP-APG-02 (`compliance/aria-apg-full.md`): checkboxes with a mixed state.

---

### A11Y-055: Slider — `role="slider"` + `aria-valuemin/max/now` + `aria-valuetext` where needed

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/slider/

**The rule**: Custom sliders (when native `<input type="range">` won't do) must declare `role="slider"`, `tabindex="0"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, and `aria-valuetext` when the numeric `aria-valuenow` doesn't convey the meaning (e.g., "Low / Medium / High" for a 3-position slider).

**Code patterns to flag**:
- Custom `<div>` thumb without `role="slider"` / `tabindex="0"`
- Missing `aria-valuenow` (no live value announcement)
- Arrow-key handlers not wired (must respond to Left/Right/Up/Down + Home/End; PageUp/PageDown are optional)
- Slider with semantic labels (Low/Medium/High) where `aria-valuenow="1"` is announced without context — needs `aria-valuetext`

**Correct pattern**:
```html
<input type="range" min="0" max="100" value="50" aria-label="Volume">

<div role="slider" tabindex="0"
     aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"
     aria-label="Volume">…</div>
```

**Quick-fix hint**: Use native `<input type="range">` whenever possible.

**Runtime caveat**: keyboard semantics (arrows, Home, End, PageUp/Down) require runtime verification.

**See also**: COMP-APG-08 (`compliance/aria-apg-full.md`): sliders with more than one thumb. COMP-APG-06: a number that goes up and down in steps, without a thumb.

---

### A11Y-056: Switch — `role="switch"` + `aria-checked`

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/switch/

**The rule**: A toggle widget that flips a setting on/off uses `<button role="switch" aria-checked="true|false">` or `<input type="checkbox" role="switch">`; a plain checkbox is also valid. Visually styled as track + thumb but semantically a two-state toggle.

**Code patterns to flag**:
- `<div onClick>` toggle without `role="switch"` or `<button>`
- `role="switch"` without `aria-checked`. A checkbox input must not have it: there the browser reports the state
- No keyboard handler on a custom switch (Space must toggle it; Enter is optional)

**Correct pattern**:
```html
<button role="switch" aria-checked="true" aria-labelledby="notif-label">
  <span id="notif-label">Email notifications</span>
</button>
```

**Quick-fix hint**: Use `<button role="switch">` or a native checkbox; both work by keyboard without extra code.

---

### A11Y-057: Tabs — `role="tablist"` + `role="tab"` + `role="tabpanel"` + roving tabindex

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/tabs/

**The rule**: Tab widgets use `<div role="tablist">` containing `<button role="tab" aria-selected aria-controls="panel-id">` triggers, and `<div role="tabpanel" id="panel-id" aria-labelledby="tab-id">` for each panel. Roving-tabindex on tabs (selected = 0, others = -1). Arrow keys navigate; Tab moves out of tablist into the active panel.

**Code patterns to flag**:
- Tab buttons without `role="tab"` / `aria-selected`
- Tab panels without `role="tabpanel"` / `aria-labelledby`
- Tabs with `tabindex="-1"` and no arrow keys: the keyboard cannot reach them (CRITICAL). If all have `tabindex="0"` the tabs work, but each one is a Tab stop (MINOR)
- `aria-selected="true"` on tab without `aria-controls` to the panel
- Multiple tabs `aria-selected="true"` simultaneously

**Correct pattern**: follow the canonical APG tabs pattern. Prefer mature libraries (Radix, react-aria, Headless UI) — getting roving tabindex + arrow nav right manually is error-prone.

**Runtime caveat**: arrow-key navigation + automatic vs. manual activation choice require runtime verification.

**See also**: COMP-APG-12 (`compliance/aria-apg-full.md`): whether a tab opens on focus or on Enter, and what the arrow keys do at the ends. COMP-APG-01: tabs that choose the slide of a carousel.

---

### A11Y-058: Toolbar — `role="toolbar"` + arrow-key + roving tabindex

**Severity**: MINOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/

**The rule**: A toolbar (a row of related buttons / toggles, e.g., a rich-text editor toolbar) uses `role="toolbar"` with `aria-label` or `aria-labelledby`. Tab moves the entire toolbar in/out of focus as a single stop; arrow keys move between toolbar items (roving tabindex).

**Code patterns to flag**:
- `role="toolbar"` without arrow keys between its controls, or without an accessible name. If the controls then have `tabindex="-1"`, the keyboard cannot reach them (CRITICAL)
- Mixed-purpose action row labeled as toolbar (toolbar should be related controls)

**Correct pattern**:
```html
<div role="toolbar" aria-label="Text formatting">
  <button tabindex="0">Bold</button>
  <button tabindex="-1">Italic</button>
  <button tabindex="-1">Underline</button>
</div>
```

**Quick-fix hint**: Reach for toolbar only when there's a clear "set of related controls" semantic; otherwise an unstyled `<div>` of buttons works fine without ARIA.

---

### A11Y-059: Tooltip — `role="tooltip"` + `aria-describedby` + hover + focus + Esc

**Severity**: MAJOR
**WCAG**: 4.1.2 Level A, 1.4.13 Level AA
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/

**The rule**: Tooltips use `role="tooltip"` on the tooltip content and `aria-describedby` on the trigger referencing the tooltip's `id`. A tooltip that only shows the name of an icon button needs no `aria-describedby`: the name itself is enough (A11Y-009). Tooltip must be triggered by BOTH hover AND keyboard focus (this is a WCAG 2.1.1 Keyboard / 2.4.7 Focus Visible requirement — APG describes both activation scenarios but does not strictly mandate both). WCAG 1.4.13 also requires dismissable via Esc without moving focus, hoverable without disappearing, and persistent until dismissed / focus lost. Note: APG tooltip pattern is marked as work-in-progress without task-force consensus.

**Code patterns to flag**:
- `title="…"` as the only place for something people need: touch and keyboard users never see it (MINOR; for icon buttons see A11Y-009). A `title` that only adds a hint is not a finding: WCAG 1.4.13 exempts it.
- Tooltip on hover only (no focus trigger) — keyboard users can't see it
- Tooltip dismissed only on mouse-leave (no Esc handler)
- Tooltip disappears when user moves pointer onto the tooltip
- A tooltip that adds something to the name of its trigger, with no `aria-describedby` there

**Correct pattern**:
```html
<button aria-describedby="save-tip">Save</button>
<span role="tooltip" id="save-tip" hidden>Saves the current draft.</span>
```

**Quick-fix hint**: Show on hover AND focus; dismiss on Esc; keep visible while pointer is over the tooltip.

**Runtime caveat**: 1.4.13 dismissability + hoverability behaviors require runtime testing.

**See also**: VVT-073 (`visual-verification-triggers/css-styling.md`): a tooltip placed with CSS anchor positioning needs a look at its place, and at hover, focus and Esc, in the browser.

---

### A11Y-060: Tree View — `role="tree"` + `role="treeitem"` + `aria-expanded` / `aria-level`

**Severity**: MINOR
**WCAG**: 4.1.2 Level A, 2.1.1 Level A
**Source**: https://www.w3.org/WAI/ARIA/apg/patterns/treeview/

**The rule**: Hierarchical tree widgets (file browsers, nav trees) use `role="tree"` on the container and `role="treeitem"` on each node, with `aria-expanded` (true/false) on expandable nodes, `aria-level` indicating depth, and `aria-selected` on the current selection.

**Code patterns to flag**:
- Nested `<ul>` rendered as a tree without `role="tree"` / `role="treeitem"`
- Expandable nodes without `aria-expanded`
- `aria-level` / `aria-setsize` / `aria-posinset` missing on a tree with **dynamic loading or virtualization** where the complete hierarchy is NOT in the DOM (APG: these attributes are conditionally required only when nodes are not all present in the DOM)
- Items with `tabindex="-1"` and no arrow keys: the keyboard cannot reach them (CRITICAL). If all have `tabindex="0"` the tree works, but each item is a Tab stop

**Correct pattern**: follow the canonical APG tree pattern — tree is one of the more complex APG widgets; prefer mature libraries (react-aria, RC Tree) over hand-rolling.

**Quick-fix hint**: For simple hierarchical navigation, consider whether disclosure (A11Y-050) or accordion (A11Y-045) would suffice; reach for full tree semantics only when the hierarchy is deep + interactive.

**Runtime caveat**: arrow-key navigation (Left collapse, Right expand, Up/Down between visible items) requires runtime verification.

**See also**: **COMP-APG-09** (`compliance/aria-apg-full.md`, "Treegrid — `role='treegrid'` + `aria-expanded` on parent rows + `aria-level` + cell navigation with expand/collapse") — Tree is the non-tabular hierarchical pattern (single column of items with expand/collapse); Treegrid extends Tree with multi-column tabular cells. When a hierarchy has no tabular columns, use Tree (A11Y-060); when it has tabular cells, use Treegrid (COMP-APG-09).
