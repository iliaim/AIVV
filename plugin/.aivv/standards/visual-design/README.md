# Appearance (VD-*)

What makes a page look calm and consistent, as far as styles and markup show it. The project's own design system comes first: its sizes, colors and spacing are right even where a rule here says something else.

| Rules | About |
|---|---|
| `VD-TYPE-` | Type: sizes, line height, weights, loading of fonts, line length. [typography.md](typography.md) |
| `VD-SPACE-` | Spacing, rhythm, size of targets, grid. [spacing.md](spacing.md) |
| `VD-COLOR-` | Color: names, meaning, transparency, gradients, dark mode. [color.md](color.md) |
| `VD-ICON-` | Icons: one style, labels, size. [iconography.md](iconography.md) |
| `VD-MOTION-` | Movement: length, easing, cost, a way to stop it. [motion.md](motion.md) |
| `VD-LAYOUT-` | Layout: container queries, sizes from the content, gaps, small screens first. [layout.md](layout.md) |

**Severity:** mostly `POLISH`, because these rules make something better that works. `MINOR` or more only where people see a defect: text that stays invisible while a font loads, a page that jumps, a fixed color that vanishes in dark mode, a carousel that nobody can stop. For contrast and other needs of people with disabilities use [accessibility/](../accessibility/README.md) instead.

## Only a Run Shows

Contrast with the real theme, how long fonts take, jumps of the page on a real device, how smooth a movement is, differences between screenshots. See [what someone has to look at](../../../skills/methodology/references/runtime-visual-verification.md#what-someone-has-to-look-at).

## Sources

Each rule names its own. Most come from [Refactoring UI](https://www.refactoringui.com/), [Material Design 3](https://m3.material.io/), [Apple's Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/), the [GOV.UK Design System](https://design-system.service.gov.uk/), [web.dev](https://web.dev/), [MDN](https://developer.mozilla.org/) and [W3C](https://www.w3.org/TR/).
