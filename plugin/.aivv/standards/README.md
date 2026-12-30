# AIVV's Rules

What AIVV knows about interfaces, accessibility, texts, code and some laws. Every rule has an ID, a usual severity, a source, what to look for in the code and a better way. The rules are a minimum, and the project's own rules come first.

[Standards Lookup](../../skills/methodology/references/standards-lookup.md) says how to find a rule and when you may cite it.

| Rules | About | Where |
|---|---|---|
| `A11Y-` | Accessibility: WCAG 2.1 and 2.2, Level A and AA | [accessibility/](accessibility/README.md) |
| `UX-` | Forms, waiting, errors, navigation, checkout, tables, search | [ui-ux/](ui-ux/README.md) |
| `MC-` | Texts on the screen | [microcopy/](microcopy/README.md) |
| `IS-` | The states that buttons, fields, lists, dialogs and messages can have | [interaction-states/](interaction-states/README.md) |
| `HEU-` | Known principles: Nielsen, Shneiderman, Laws of UX, how people think | [ux-heuristics/](ux-heuristics/README.md) |
| `UJ-` | Whether a first-time user finds a feature and succeeds | [user-journey.md](user-journey.md) |
| `VD-` | How it looks: type, spacing, color, icons, movement, layout | [visual-design/](visual-design/README.md) |
| `DP-` | Tricks that work against the user, and those that a law forbids (`DP-LEGAL-`) | [dark-patterns/](dark-patterns/README.md) |
| `COMP-` | WCAG Level AAA, ARIA patterns, laws | [compliance/](compliance/README.md) |
| `I18N-` | Several languages: texts, dates, numbers, money, right to left | [i18n/](i18n/README.md) |
| `CQ-` | Simple code inside a file | [code-quality.md](code-quality.md) |
| `AS-` | Structure across files | [architecture.md](architecture.md) |
| `VVT-` | Changes that someone has to look at on the screen | [visual-verification-triggers/](visual-verification-triggers/README.md) |
| `RTV-` | Results of a run: axe-core, measured contrast, screenshots | [runtime-visual.md](runtime-visual.md) |

## What the Code Does Not Show

Contrast on the screen, whether the focus can be seen, how a movement feels, the layout on a phone, what a screen reader says: only a run shows these. Do not report them as findings from reading the code. Say [what someone has to look at](../../skills/methodology/references/runtime-visual-verification.md#what-someone-has-to-look-at).

## Adding or Changing a Rule

1. **A source.** Cite a page of W3C, a law, a known design system or published research, and read it. "We think it is good practice" is not enough.
2. **A check from the code.** What only a run shows belongs in `runtime-visual.md` or the triggers.
3. **One rule per defect.** If another family has the rule already, only point to it: "Same rule as …; use and cite that one."
4. **A severity in proportion**, and samples that work: the bad one fails, the good one does not.
5. **A heading `### PREFIX-ID: title`** in the file of its topic, with the next free number. IDs are never changed, reused or removed. Then run `node scripts/standards-index.mjs write` in AIVV's repository. It writes `index.json`, which the lookup uses; do not edit that by hand.
