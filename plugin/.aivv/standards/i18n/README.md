# Several Languages and Countries (I18N-*)

| Rules | About |
|---|---|
| `I18N-STR-` | Texts: translation, plurals, gender, order of words, sorting and searching, missing translations. [strings.md](strings.md) |
| `I18N-FMT-` | Dates, times, numbers, money, lists, names of languages, cutting text, choosing the language. [formatters.md](formatters.md) |
| `I18N-RTL-` | Languages written from right to left, and texts that mix both directions. [rtl-bidi.md](rtl-bidi.md) |

`lang` and the page title are in [accessibility/document-language.md](../accessibility/document-language.md) (A11Y-001 to A11Y-003, A11Y-072).

**Which languages the project serves decides what is a defect.** [The lens](../../lenses/i18n.md#focus) says how to find out. In a product with one language and no plan for more, a text that stands in the code is none.

**Severity:** Each rule says when it counts and how much. `MAJOR` means that people read something wrong or do not understand it. The rules about right-to-left languages count only where the project serves or plans one, except two: names inside a sentence (I18N-RTL-03) and hidden characters that deceive (I18N-RTL-05).

## Where to Check

[CLDR](https://cldr.unicode.org/) has plural rules and formats for each language ([charts](https://www.unicode.org/cldr/charts/)), [ICU](https://unicode-org.github.io/icu/userguide/format_parse/messages/) the form of messages, [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl) the `Intl` interfaces, and [W3C](https://www.w3.org/International/) language tags and direction.
