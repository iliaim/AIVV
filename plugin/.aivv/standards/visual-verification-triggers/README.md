# Visual Verification Triggers

Changes that can look or behave wrong on the screen although the code reads well. When one of these rules fits, the reviewer says what someone has to look at. [How It Looks and Runs](../../../skills/methodology/references/runtime-visual-verification.md#what-someone-has-to-look-at) says where that goes in the answer. It is not a finding, and the reviewer does not start the program.

Each rule can be checked from file paths and changed lines alone. Name every trigger that fits, with its ID.

With `/aivv --runtime`, AIVV also writes Playwright probes that the user can run, and reads their results. [runtime-visual.md](../runtime-visual.md) has the rules for those results.

## Files

For the rules in each file, run `node <plugin>/tools/standards-lookup.mjs --family visual-verification-triggers`.

| File | Changes |
|---|---|
| [css-styling.md](css-styling.md) | CSS and styling |
| [component-composition.md](component-composition.md) | Component composition and layout primitives |
| [state-interaction.md](state-interaction.md) | State, interaction and form flows |
| [assets.md](assets.md) | Images, SVG, media |
| [responsive.md](responsive.md) | Responsive and mobile behavior |
| [accessibility-code.md](accessibility-code.md) | Accessibility code |
| [modern-platform.md](modern-platform.md) | Newer features of the web platform (Baseline 2022 and later) |
| [framework-observer.md](framework-observer.md) | Framework boundaries and DOM observers |

Put a new trigger into the file of its domain, not into `modern-platform.md` or `framework-observer.md`.

## Examples

| Change | Triggers | What to look at |
|---|---|---|
| `Navbar.module.css` gets `position: sticky; top: 0; z-index: 40` | VVT-001, VVT-002 | The bar stays at the top while scrolling, does not cover dialogs or menus, and looks right on a phone, a tablet and a desktop |
| `SignupForm.tsx` gets a validation schema, `aria-invalid`, `aria-describedby` and error texts | VVT-014, VVT-026 | Sending the empty form moves the focus to the first wrong field, a screen reader reads the error, and the error color has a contrast of 4.5:1 |
| `Header.tsx` uses another icon of the same package | VVT-020 | The icon lines up with the text, has a contrast of 3:1, and its accessible name still fits |
| `dateFormat.ts` formats dates in another way, with no change to markup, styles or images | none | |
