# Visual Verification Triggers

Changes that can look or behave wrong on the screen although the code reads well. When one of these rules fits, the reviewer says what someone has to look at. [How It Looks and Runs](../../../skills/methodology/references/runtime-visual-verification.md#what-someone-has-to-look-at) says where that goes in the answer. It is not a finding, and the reviewer does not start the program.

"When" can be checked from file paths and changed lines alone. A style counts wherever it stands: in a CSS file, in a `style` attribute, in CSS-in-JS such as styled-components, or as a Tailwind class. "Look at" is what only a run, a real device or a person shows. Name every trigger that fits, with its ID, and of its points only those that matter for the change.

With `/aivv --runtime`, AIVV also writes Playwright probes that the user can run, and reads their results. [runtime-visual.md](../runtime-visual.md) has the rules for those results.

## How to Look

In Chrome, the developer tools show other screen sizes, a touch screen, a slow network and a slow device. Their "Rendering" tab switches on reduced motion, dark mode, more contrast and forced colors, as the settings of the operating system do. Three things need more:

- What a browser draws itself, such as form fields and scrollbars: look in Chrome, Safari and Firefox
- On-screen keyboard, autofill and scrolling with a finger: a real phone
- What is said aloud: a screen reader

For a newer browser feature, the page under "Source" shows which browsers have it. If the project supports a browser without it, look there too: everything can still be read and used. For a framework, read the page for the version that the project uses.

## Files

[Standards Lookup](../../../skills/methodology/references/standards-lookup.md) says how to find a rule without reading them all.

| File | Changes |
|---|---|
| [css-styling.md](css-styling.md) | CSS and styling |
| [component-composition.md](component-composition.md) | Components, layout, dialogs, new versions of UI packages |
| [state-interaction.md](state-interaction.md) | State, interaction and form flows |
| [assets.md](assets.md) | Images, SVG, media |
| [responsive.md](responsive.md) | Responsive and mobile behavior |
| [accessibility-code.md](accessibility-code.md) | Accessibility code |
| [modern-platform.md](modern-platform.md) | Newer browser features (from 2022 on) |
| [framework-observer.md](framework-observer.md) | Framework boundaries and DOM observers |

Put a new trigger into the file of its domain, not into `modern-platform.md` or `framework-observer.md`.

## Examples

| Change | Triggers | What to look at |
|---|---|---|
| `Navbar.module.css` gets `position: sticky; top: 0; z-index: 40` | VVT-001, VVT-002 | The bar stays at the top while scrolling, does not cover dialogs or menus, and looks right on a phone, a tablet and a desktop |
| `SignupForm.tsx` gets a validation schema, `aria-invalid`, `aria-describedby` and error texts | VVT-014, VVT-026 | Sending the empty form moves the focus to the first wrong field, a screen reader reads the error, and the error color has a contrast of 4.5:1 |
| `Header.tsx` uses another icon of the same package | VVT-020 | The icon lines up with the text, has a contrast of 3:1, and its accessible name still fits |
| `package.json` goes from Tailwind 3 to 4, and no component changes | VVT-074 | The main pages, a form and a dialog before and after: borders, focus rings, spacing, and where the dialog stands |
| `dateFormat.ts` formats dates in another way, with no change to markup, styles or images | none | |
