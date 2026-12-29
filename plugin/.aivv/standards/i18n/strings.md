# Internationalization — strings, translation, pluralization

Part of [.aivv/standards/i18n/](README.md) (I18N-STR-NN). This subfile covers locale-aware code patterns for user-facing strings: translation-function discipline, pluralization, gender/grammatical agreement, message-key conventions, and string-formatting safety.

### I18N-STR-01: All user-facing strings must use a translation function (no hardcoded language)

**Severity**: MAJOR
**Authority**: ICU User Guide; Apple Human Interface Guidelines
**Source**: https://unicode-org.github.io/icu/userguide/locale/resources.html — verbatim ICU: "the translatable data should be kept separately, in a format that allows translators easy access." + https://developer.apple.com/design/human-interface-guidelines/inclusion#Languages

**The rule**: Every visible-to-user string — button labels, headings, body copy, placeholders, alt text, aria-label, error messages, toast notifications, tooltips, page titles — MUST pass through a translation function (`t("key")`, `gettext("key")`, `i18n.t("key")`, `<FormattedMessage id="key">`, `{$translate}`) rather than appearing as a hardcoded literal in source. Hardcoded strings prevent localization downstream and lock the product to one language. Exceptions: developer-only diagnostics (console errors, debug logs intended for engineers reading code), trademarked product names (never translate "Apple Inc.", "iPhone", brand-specific terminology), and inline `aria-hidden="true"` decorative content where the string carries no semantic value.

**Code patterns to flag**:
- React JSX with literal English string: `<button>Save</button>` (should be `<button>{t("save")}</button>`)
- Vue template with literal: `<button>{{ "Submit" }}</button>` (should be `<button>{{ $t("submit") }}</button>`)
- HTML hardcoded `alt`/`title`/`placeholder` attributes containing English prose: `<input placeholder="Enter your name">`
- Toast/alert function calls with literal: `toast.success("Account created!")`
- Hardcoded `aria-label` values: `<button aria-label="Close dialog">×</button>` (the label is user-facing for screen-readers)
- Error-message thrown to UI: `throw new Error("Email is required")` when the error reaches a user-visible toast (NOT when caught and translated downstream)

**Correct pattern**:
```jsx
// React with react-i18next
const form = (
  <form onSubmit={onSave}>
    <label htmlFor="email">{t("form.email.label")}</label>
    <input id="email" type="email" autoComplete="email" placeholder={t("form.email.placeholder")} />
    <button type="submit">{t("button.save")}</button>
  </form>
);
toast.success(t("notification.account_created"));
```
```vue
<!-- Vue with vue-i18n -->
<button type="button" @click="onSave">{{ $t("button.save") }}</button>
```

**Quick-fix hint**: Extract every user-facing literal into a translation key + message-catalog entry. Use namespaced keys (`button.save`, `form.email.label`) for organization. Aggressive `eslint-plugin-i18n-text` / `eslint-plugin-react-intl` / language-specific lint rules catch most cases automatically; ensure the linter is configured for ALL user-visible string contexts (JSX text, attributes carrying user-visible values, function calls to toast/alert/notification APIs).

**See also**: **A11Y-001** (`accessibility/document-language.md`, "`<html>` element must have a `lang` attribute") — even when strings ARE translated, the document `lang` attribute must match the actual rendered language for assistive tech speech synthesis. I18N-STR-01 ensures strings are translatable; A11Y-001 ensures the chosen translation is correctly announced. **I18N-STR-02** (this file, pluralization) — translation alone isn't enough; pluralization rules vary across languages and must use CLDR-aware libraries.

---

### I18N-STR-02: Pluralization must use CLDR-aware library (NOT `if count === 1` or `count !== 1`)

**Severity**: MAJOR
**Authority**: Unicode CLDR Plural Rules; ICU MessageFormat
**Source**: https://cldr.unicode.org/index/cldr-spec/plural-rules — verbatim CLDR normative requirement: "other (required—general plural form—also used if the language only has a single form)". Verbatim language-variation framing: "Languages vary in how they handle plurals of nouns or unit expressions... Some languages have two forms, like English; some languages have only a single form; and some languages have multiple forms." MDN reference: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules — verbatim API definition: `Intl.PluralRules.prototype.select()` returns one of "zero", "one", "two", "few", "many", "other" per locale rules.

**The rule**: Pluralization MUST use a CLDR-aware library that selects among the six plural categories (`zero` / `one` / `two` / `few` / `many` / `other`) per the target locale's CLDR plural rules. Hardcoded English-only logic (`count === 1 ? "1 item" : count + " items"`) breaks for: Arabic (6 forms including dual `two` + special forms for 3-10 + 11-99), Russian/Polish/Ukrainian/Czech (3-4 forms including `few` for 2-4-but-not-12-14), Welsh (uses all 6 categories), Japanese/Chinese/Korean (single form only — but `count === 1 ? "1" : "N+"` already over-specifies). The CLDR `other` category is the mandatory fallback for languages with single plural forms; per CLDR normative spec, every plural-marked string must include an `other` form even for languages where it duplicates the singular.

**Code patterns to flag**:
- `${count} ${count === 1 ? "item" : "items"}` (English-only hardcoded conditional)
- `count !== 1 ? "items" : "item"` (same defect, inverted)
- Translation-function call with the LITERAL `count` interpolated into a non-pluralized key: `t("cart.items.count", { count })` where the translation file's value is `"You have {count} items"` (the "items" string itself isn't pluralized — translators have to write `"items"` not `"item"|"items"`)
- Manual switch statement on `count` without CLDR consultation: `switch(count) { case 0: ...; case 1: ...; default: ...; }`
- React `{count > 1 ? plural : singular}` pattern

**Correct pattern**:
```jsx
// Intl.PluralRules native API
const pluralRules = new Intl.PluralRules(locale);
const form = pluralRules.select(count); // "zero" | "one" | "two" | "few" | "many" | "other"
return messages[`cart.items.${form}`].replace("{count}", count);

// ICU MessageFormat via react-intl
<FormattedMessage
  id="cart.items"
  defaultMessage="{count, plural, =0 {No items} one {# item} few {# items} other {# items}}"
  values={{ count }}
/>

// i18next plural keys
// cart.items_zero: "No items"
// cart.items_one: "1 item"
// cart.items_few: "{{count}} items" (Polish/Russian)
// cart.items_many: "{{count}} items" (Polish/Russian)
// cart.items_other: "{{count}} items"
t("cart.items", { count });
```

**Quick-fix hint**: Replace English-only conditional pluralization with `Intl.PluralRules` (native browser API) or ICU MessageFormat (via react-intl / format-message / i18next-icu). For each pluralized string, the message catalog should carry per-locale plural-form variants (at minimum: `one` + `other`; richer locales also need `zero`/`two`/`few`/`many`). When in doubt, consult the Unicode CLDR Charts (`https://www.unicode.org/cldr/charts/`) for the target locale's plural rule classifications.

**See also**: **I18N-STR-01** (this file, translation-function discipline) — pluralization is one of the canonical patterns where translation alone is insufficient; CLDR-aware plural-form selection is required. **I18N-STR-03** (this file, lang attribute matching) — pluralization rules depend on the locale; the runtime `<html lang>` value should match the locale passed to `Intl.PluralRules` so screen-readers and the visible content agree.

---

### I18N-STR-03: Runtime `<html lang>` value matches the active user-language locale (composes with A11Y-001)

**Severity**: MAJOR
**Authority**: WCAG 3.1.1 Language of Page Level A; BCP 47 language tag standard (RFC 5646)
**Source**: https://www.w3.org/WAI/WCAG21/Understanding/language-of-page.html — verbatim normative SC text: "The default human language of each web page can be programmatically determined."

**The rule**: When a multilingual application renders translated content for the user's chosen locale, the `<html lang="...">` attribute MUST update to reflect that locale (e.g., `<html lang="ja">` when serving Japanese content, `<html lang="ar">` when serving Arabic content). Static `<html lang="en">` hardcoded in templates breaks the SC for non-English users and degrades assistive-technology speech synthesis (screen readers default to the wrong pronunciation rules), spell-checkers (apply wrong language rules), and automated translation services (mis-detect source language). For SPAs, the `lang` attribute must update on locale change without page reload — otherwise assistive-tech announcement of the now-translated content uses the prior locale's phonetics. A11Y-001 enforces the `lang` attribute's PRESENCE (WCAG baseline); I18N-STR-03 extends to runtime CORRECTNESS (the attribute's VALUE matches the rendered language).

**Code patterns to flag**:
- HTML template with static `<html lang="en">` regardless of user locale (server-side: should be `<html lang="{{ locale }}">`; SPA: should be set imperatively on locale change)
- Multilingual SPA where the locale-switcher changes UI text but does NOT update `document.documentElement.lang`
- Locale-detection code that picks the language for content rendering but doesn't update the `lang` attribute (drift between rendered content and declared language)
- Templating engine that interpolates the locale into translations but leaves `lang` hardcoded
- Next.js / Remix / Astro app with i18n routing (`/en/...`, `/ja/...`) but a shared `_document.tsx` with hardcoded `<Html lang="en">`

**Correct pattern**:
```tsx
// Server-side rendering (Next.js)
// pages/_document.tsx
import { Html, type DocumentProps } from "next/document";
export default function Document({ locale = "en" }: DocumentProps) {
  return <Html lang={locale}>...</Html>;
}

// Client-side locale change (vanilla)
function setLocale(newLocale: string) {
  document.documentElement.lang = newLocale; // e.g., "ja", "ar", "fr-CA"
  i18n.changeLanguage(newLocale);
  // Set dir together with lang (I18N-RTL-01)
  document.documentElement.dir = getDir(newLocale); // getDir: see I18N-RTL-01
}

// React with react-i18next + react-helmet
import { Helmet } from "react-helmet-async";
import { useTranslation } from "react-i18next";
function App() {
  const { i18n } = useTranslation();
  return <Helmet htmlAttributes={{ lang: i18n.language, dir: getDir(i18n.language) }}>...</Helmet>;
}
```

**Quick-fix hint**: Bind `<html lang>` to the current locale via your i18n library's runtime locale. Keep the tag short (`ja`, `en`); add a region or script only where it matters (`pt-BR`, `zh-Hant`) per A11Y-072. For SPAs, hook the locale-change event to update `document.documentElement.lang` (and optionally `dir`) atomically with the i18n library's locale switch.

**See also**: **A11Y-001** (`accessibility/document-language.md`, "`<html>` element must have a `lang` attribute") — A11Y-001 is the WCAG 3.1.1 baseline (lang attribute must be PRESENT); I18N-STR-03 extends to runtime CORRECTNESS (the VALUE must match the rendered language). The two rules compose: a multilingual SPA passing A11Y-001 (lang attribute always present) may still fail I18N-STR-03 (lang attribute always says "en" regardless of rendered content). **A11Y-072** (same A11Y file, "Keep `lang` values short; add a region or script only where it matters") — informs the format of the value I18N-STR-03 enforces. **I18N-STR-02** (this file, CLDR-pluralization) — the locale passed to `Intl.PluralRules` should match `<html lang>` to keep pluralization in sync with the rendered language.

---

### I18N-STR-04: Gender / grammatical agreement uses ICU `select` (not English-only conditionals)

**Severity**: MAJOR
**Authority**: ICU MessageFormat (Unicode-org canonical specification)
**Source**: https://unicode-org.github.io/icu/userguide/format_parse/messages/ — verbatim ICU on `select`: "Use a `\"select\"` argument to select sub-messages via a fixed set of keywords."

**The rule**: When a user-facing message varies by grammatical gender, social-honorific category, or any other fixed-set-of-keywords categorical variable, the i18n message MUST use ICU MessageFormat `{varname, select, ...}` (or framework equivalents — `<FormattedMessage>` `select` syntax in react-intl; i18next's pluralization-style key suffixing; Vue I18N's named placeholders) rather than English-only conditional logic. Hardcoded `${user.gender === "male" ? "he" : "she"}` patterns break for languages with: (a) gender-neutral pronouns (Finnish "hän"; spoken English "they"); (b) multiple grammatical genders (German der/die/das; many languages have masculine/feminine/neuter on nouns and adjectives); (c) honorific levels (Japanese plain vs polite vs honorific forms); (d) inclusive-language norms varying across locales (Spanish "amigos/amigas/amigues"). ICU `select` defers the categorical-mapping to per-locale translation files where translators can use their language's correct forms.

**Code patterns to flag**:
- `${user.gender === "male" ? "he" : "she"}` — English-only conditional on a categorical variable
- `friendCount === 1 ? "her" : "them"` — English pronoun selection (also intersects pluralization per I18N-STR-02)
- `gender === "M" ? "Mr." : "Ms."` — title selection hardcoded to English honorifics
- React: `<span>{gender === "f" ? "elle" : "il"}</span>` (any English-or-target-only hardcoded categorical)
- Hardcoded category-fork in any user-facing string surface where the variant is a categorical variable (not just gender — also "online/offline", "verified/unverified", "premium/free" when those drive grammatical agreement in translated copy)

**Correct pattern**:
```jsx
// react-intl with ICU select
<FormattedMessage
  id="post.shared_by_user"
  defaultMessage="{gender, select, male {He shared this post} female {She shared this post} other {They shared this post}}"
  values={{ gender: post.author.gender }}
/>
```
```jsx
// select and plural in one message: select outside, plural inside
<FormattedMessage
  id="user.invited_friends"
  defaultMessage={`{gender, select,
    male {He invited {count, plural, one {# friend} other {# friends}}}
    female {She invited {count, plural, one {# friend} other {# friends}}}
    other {They invited {count, plural, one {# friend} other {# friends}}}
  }`}
  values={{ gender, count }}
/>
```
```js
// i18next: the context picks the key; the key without a suffix is the fallback
// post.shared_by_user_male: "He shared this post"
// post.shared_by_user_female: "She shared this post"
// post.shared_by_user: "They shared this post"
t("post.shared_by_user", { context: gender });
```

**Quick-fix hint**: For any user-facing string that branches on a categorical variable, route the branching through ICU `select` (react-intl / FormatJS / format-message) OR i18next's `context` key-suffixing. The key insight: the categorical-to-text mapping is TRANSLATION DATA, not application logic — it lives in the message catalog where translators control it, not in the codebase where it's locked to one language's forms. Every ICU `select` needs an `other` branch as the fallback; in i18next the fallback is the key without a context suffix.

**See also**: **I18N-STR-02** (this file, CLDR pluralization) — `select` and `plural` are sibling ICU MessageFormat constructs; both defer per-locale variant selection to the message catalog. When a message branches on BOTH a categorical variable AND a count, ICU nests `select` outside and `plural` inside per the spec's nesting guidance. **I18N-STR-05** (this file, no-concatenation discipline) — `select` is the canonical pattern for composing a single message that varies categorically; the alternative (concatenating per-category fragments) violates I18N-STR-05.

---

### I18N-STR-05: Never concatenate translated fragments — use a single message with placeholders

**Severity**: MAJOR
**Authority**: ICU MessageFormat (Unicode-org canonical specification)
**Source**: https://unicode-org.github.io/icu/userguide/format_parse/messages/ — verbatim ICU on message composition: "If the user-visible string were concatenated directly from fragments and formatted elements, then translators would not be able to rearrange the pieces, and they would have a hard time translating each of the string fragments." Verbatim companion requirement: messages must be "written and translated as a single unit, typically a string with placeholder syntax for the variable elements".

**The rule**: User-facing strings MUST be composed as a single message with placeholders for variable elements — NEVER by concatenating multiple translated fragments. The reason is that word order varies across languages: English "You have 3 new messages from Bob" maps to Japanese "ボブさんから3件の新着メッセージがあります" (subject-object-verb with the postpositional `から` particle in a completely different position) and to German "Sie haben 3 neue Nachrichten von Bob" (verb-second word order). Concatenation locks the word-order to whichever language wrote the source code; translators cannot rearrange fragments because the application's string-assembly code wires them in a fixed order. Single-message-with-placeholders pattern lets translators write each language's natural form: `t("messages.new_from_user", { count, name })` resolves to per-locale message templates carrying that locale's natural word order with `{count}` + `{name}` placeholders positioned wherever the language requires.

**Code patterns to flag**:
- String concatenation of translated parts: `t("greeting") + " " + user.name + "!"` (the comma + exclamation + name-position are all locked to English convention)
- Template-literal concatenation: `` `${t("you_have")} ${count} ${t("new_messages")}` `` — same problem, three translated fragments locked in English order
- React JSX composition: `<Trans>You have</Trans> {count} <Trans>new messages</Trans>` — three translation units glued together with English-order assumption
- Conditional fragment-stitching: `t("greeting") + (isFriend ? t("buddy") : t("user")) + "!"`
- Helper function that returns a partial sentence to be concatenated downstream: `getGreeting() + " " + getNamePart() + "!"`

**Correct pattern**:
```jsx
// react-intl single-message with placeholders
<FormattedMessage
  id="dashboard.greeting"
  defaultMessage="Hello, {name}! You have {count, plural, one {# new message} other {# new messages}} from {sender}."
  values={{ name: user.name, count: newMessageCount, sender: latestSenderName }}
/>

// Vue I18N
$t("dashboard.greeting", { name: user.name, count: newMessageCount, sender: latestSenderName })

// i18next
t("dashboard.greeting", { name, count, sender })
// en, greeting_one:   "Hello, {{name}}! You have {{count}} new message from {{sender}}."
// en, greeting_other: "Hello, {{name}}! You have {{count}} new messages from {{sender}}."
// de, greeting_one:   "Hallo, {{name}}! Sie haben {{count}} neue Nachricht von {{sender}}."
// de, greeting_other: "Hallo, {{name}}! Sie haben {{count}} neue Nachrichten von {{sender}}."
// ja, greeting_other: "{{name}}さん、こんにちは！ {{sender}}さんから{{count}}件の新着メッセージがあります。"
```

**Quick-fix hint**: For ANY user-visible string with variable parts, author it as a single message-catalog entry containing placeholders (`{name}`, `{count}`, `{date}`, `<link>...</link>` for JSX-embedded markup via react-intl's `<FormattedMessage>` rich-text syntax) — NEVER stitch translated fragments together with string concatenation. If the message contains formatted elements (numbers, dates, links, bold/italic emphasis), use the i18n library's rich-text formatting syntax to keep the entire message as one unit.

**See also**: **I18N-STR-04** (this file, ICU select for categorical agreement) — `select` is one canonical compose-into-single-message pattern; I18N-STR-05 generalizes to ALL variable elements (counts, names, dates, formatted numbers, embedded markup). **I18N-STR-02** (this file, CLDR pluralization) — pluralization patterns are a subset of single-message-with-placeholders; concatenating a singular and plural fragment violates I18N-STR-05 and breaks pluralization for non-English locales simultaneously.

---

### I18N-STR-06: Locale fallback follows CLDR parents, then the app's declared default language

**Severity**: MAJOR
**Authority**: Unicode CLDR parent locales; ICU User Guide
**Source**: https://unicode-org.github.io/icu/userguide/locale/resources.html — verbatim ICU: "If it doesn't exist, a more general resource bundle will be used. If there are no such resource bundles, a resource bundle for default locale will be used." Parents of each locale: https://github.com/unicode-org/cldr/blob/main/common/supplemental/supplementalData.xml (`parentLocales`). i18next (https://www.i18next.com/principles/fallback): "set fallbackLng to the language your app is written in".

**The rule**: When a translation is missing from the user's locale, look in its CLDR parents first (`es-MX` → `es-419` → `es`; `pt-BR` → `pt`; `zh-Hant-HK` → `zh-Hant`, never to `zh`, which is Simplified Chinese), then in the app's declared default language. People then read their own language wherever a translation exists. Falling back to the default language is normal, but the team must be able to see where it happens: log it, or compare the catalogs in CI.

**Code patterns to flag**:
- Fallback that skips an available parent locale (`es-MX` → `en` when `es` exists)
- `zh-HK` or `zh-TW` resolved to `zh` or `zh-Hans` although a `zh-Hant` catalog exists
- Server-side rendering that responds with English content when the requested locale's catalog is missing, with no error or warning logged
- Translation-loading code that catches "catalog not found" and silently returns English text without telemetry
- Locale-detection code that maps `accept-language: es-MX,es;q=0.9,en;q=0.5` to `en` (English) instead of `es-MX` or `es`

**Correct pattern**:
```typescript
import i18next from "i18next";
const SUPPORTED = ["en", "es", "zh-Hans", "zh-Hant"]; // no plain "zh": zh-Hant would fall back to it

i18next.init({
  // resolveLocale: see I18N-FMT-10 (es-MX → es, zh-HK → zh-Hant). i18next alone turns zh-HK into zh-Hans.
  lng: resolveLocale([...navigator.languages], SUPPORTED, "en"),
  supportedLngs: SUPPORTED,
  fallbackLng: "en", // the app's declared default language
  // reporting missing keys: see I18N-STR-09
});
```

**Quick-fix hint**: Resolve the requested locale to a supported one with a locale matcher (I18N-FMT-10) and set the library's default language: `fallbackLng: "en"` (i18next) and `defaultLocale="en"` (react-intl) are right when English is the declared default. i18next looks in the parent language by itself; react-intl takes the messages of one locale only, so merge the parent's in: `{ ...messages.es, ...messages["es-MX"] }`.

**See also**: **I18N-STR-03** (this file, runtime lang-attribute correctness) — locale fallback affects what content gets rendered; the `<html lang>` attribute must reflect the ACTUALLY-rendered language, not the requested-but-fallen-back locale. If user requests `es-MX` and the app falls back to `es`, the `<html lang>` should say `es`, not `es-MX` (composes with I18N-STR-03's runtime-correctness rule). **I18N-STR-01** (this file, translation-function discipline) — translation-function discipline alone is insufficient; the fallback chain determines what users actually see when a key is missing from their locale.

---

### I18N-STR-07: Locale-aware sorting uses `Intl.Collator` (not `Array.sort()` default lexicographic order)

**Severity**: MAJOR
**Authority**: ECMAScript Intl.Collator API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Collator — verbatim MDN example demonstrating locale-aware collation: "in German, ä has a as the base letter" — `new Intl.Collator("de", { sensitivity: "base" }).compare("ä", "a")` returns `0`. Default JavaScript `Array.sort()` lexicographic comparison ignores locale-specific collation rules.

**The rule**: Any user-visible sort (alphabetical names list, sorted dropdown options, country/language picker, search-result ranking by name, autocomplete suggestion ordering) MUST use `Intl.Collator` with the user's locale — NEVER the default `Array.sort()` lexicographic comparison. Default `Array.sort()` compares Unicode code points: `["ä", "z"].sort()` returns `["z", "ä"]` because `ä` (U+00E4) has a higher code point than `z` (U+007A). This is wrong for German (`ä` sorts with `a`, before `z`), Swedish (`ä` sorts AFTER `z`), and many other locales. Even for English-only audiences, the default lexicographic comparison breaks: case-sensitivity puts capitals before lowercase (`"Banana" < "apple"`); accented letters sort to the end (`"éclair" > "zebra"`); numerics use lexicographic order (`"item10" < "item2"`).

**Code patterns to flag**:
- `array.sort()` with no comparator on an array of user-visible strings (locale-naïve lexicographic order)
- `array.sort((a, b) => a.localeCompare(b))` without explicit locale (defaults to system locale; non-deterministic across users)
- `array.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))` (manual case-folding is wrong for Turkish dotted-I — `İ`/`I`/`ı`/`i` form two separate case pairs; use `Intl.Collator` with `sensitivity: "base"` or `"accent"` instead)
- React/Vue components rendering sorted lists where the sort runs at render-time without locale awareness
- Server-side sorting in a SQL query using `ORDER BY column` (database-default collation) returned to a client expecting locale-aware order

**Correct pattern**:
```typescript
// Sort names with the user's locale
const byName = new Intl.Collator(userLocale);
items.sort((a, b) => byName.compare(a.name, b.name));

// File names: "item2" before "item10"
const byFileName = new Intl.Collator(userLocale, { numeric: true });
files.sort((a, b) => byFileName.compare(a.name, b.name));

// Reusable collator stored at module scope (Intl.Collator construction is expensive — cache per locale)
const collators = new Map<string, Intl.Collator>();
function getCollator(locale: string, options?: Intl.CollatorOptions) {
  const key = `${locale}|${JSON.stringify(options)}`;
  if (!collators.has(key)) collators.set(key, new Intl.Collator(locale, options));
  return collators.get(key)!;
}
```

**Quick-fix hint**: For any user-visible sort, construct an `Intl.Collator` with the user's locale + appropriate options (`numeric: true` for filenames/versions; `sensitivity` per accent-handling needs) and use its `.compare()` method as the `Array.sort()` callback. Cache the collator per (locale, options) tuple — construction is non-trivial. For server-side sorting, either send the locale to the database (PostgreSQL `COLLATE "de_DE"` clauses) OR re-sort client-side with `Intl.Collator`.

**See also**: **I18N-STR-03** (this file, runtime lang-attribute correctness) — the locale passed to `Intl.Collator` should match `<html lang>` to keep sort order consistent with the rendered content's language. **I18N-STR-08** (this file, accent-insensitive search) — the same API with `sensitivity: "base"`.

---

### I18N-STR-08: Accent-insensitive search/comparison uses `Intl.Collator` with `sensitivity: "base"`

**Severity**: MAJOR
**Authority**: ECMAScript Intl.Collator API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Collator — `Intl.Collator` `sensitivity` option (per MDN constructor option-table summary; paraphrased — see ECMA-402 §10.1.1 + MDN reference for canonical wording): `"base"` ignores accent and case differences, `"accent"` distinguishes accents but ignores case, `"case"` distinguishes case but ignores accents, `"variant"` distinguishes all differences.

**The rule**: When the text a user types should match data with accents (user types "Munchen" or "Muenchen" and expects "München"; types "cafe" and expects "café"), compare with `Intl.Collator` and `sensitivity: "base"`, which ignores accents and case — NEVER with `String.prototype.includes()` / `===` / regex on lowercased strings, which keep the accents. The result depends on the locale: with `usage: "search"`, German treats "ü" as "ue", not as "u", so compare with a second collator that folds plain accents (see the sample). Other names, such as "Munich" for "München", need search aliases. Manual `String.normalize("NFD").replace(/[\u0300-\u036f]/g, "")` (the "decompose + strip combining marks" pattern) only approximates this: it misses letters that do not decompose (Polish `ł`, German `ß`, Danish `ø`) and ligatures (`ﬃ` vs `ffi`), and it merges different letters (Cyrillic `й` becomes `и`). `Intl.Collator` handles all these cases per CLDR collation data.

**Code patterns to flag**:
- `data.filter(d => d.name.toLowerCase().includes(query.toLowerCase()))` — locale-naïve case-folding + no accent-folding
- `data.filter(d => d.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(stripped))` — manual accent-fold pattern (misses `ł`, `ß`, `ø` and ligatures)
- Regex search with `i` flag treating it as accent-insensitive (`/munchen/i` does NOT match "München")
- `Array.find` / `Array.some` with `===` on user-input vs data with potential accent variants
- Search-input handler that pre-strips accents from query but doesn't apply the same transformation to data (asymmetric folding produces inconsistent results)

**Correct pattern**:
```typescript
// Two collators: the user's own search rules, plus plain accent folding
const collators = [userLocale, "en"].map((l) => new Intl.Collator(l, { usage: "search", sensitivity: "base" }));

function matchesQuery(item: { name: string }, query: string): boolean {
  if (!query) return true;
  const n = item.name.length, q = query.length;
  for (let i = 0; i < n; i++) {
    // equal strings can differ in length ("ü" = "ue", "ß" = "ss"), so try shorter and longer parts
    for (let len = Math.max(1, Math.floor(q / 2)); len <= Math.min(n - i, q * 2); len++) {
      const part = item.name.slice(i, i + len);
      if (collators.some((c) => c.compare(part, query) === 0)) return true;
    }
  }
  return false;
}
```

**Quick-fix hint**: For user-facing search where accents and case should not matter, test `.compare() === 0` with `Intl.Collator` and `{ usage: "search", sensitivity: "base" }`, in the user's locale and in one that folds plain accents. The API has no substring search, so compare parts of the text, and let their length differ from the query's. For large data, search on the server: PostgreSQL `unaccent` (`ILIKE` and `citext` ignore case only) or the Elasticsearch `asciifolding` token filter.

**See also**: **I18N-STR-07** (this file, locale-aware sorting) — sibling `Intl.Collator` use-case for SORTING (uses default `sensitivity: "variant"` or `"accent"`); I18N-STR-08 covers SEARCH (uses `sensitivity: "base"`). Both depend on `Intl.Collator` and locale-aware construction. **I18N-STR-03** (this file, runtime lang-attribute) — the locale passed to `Intl.Collator` should match `<html lang>` for consistency between rendered content and search behavior.

---

### I18N-STR-09: Missing-translation handling must signal the defect — never silently render empty / fallback-to-English-only

**Severity**: MAJOR
**Authority**: i18next missing-key handling conventions; FormatJS missing-translation telemetry patterns
**Source**: https://www.i18next.com/principles/fallback — verbatim i18next: "If a key does not return a value, the key acts as a fallback" and "A raw key in your UI means a translation is missing; i18next-cli status lists them before you release." An empty string counts as missing since version 27, and before that only with `returnEmptyString: false` ([migration guide](https://www.i18next.com/misc/migration-guide)).

**The rule**: When a translation is missing, the user MUST still get a readable text and the team MUST get a signal. The user sees the text of a parent locale or of the declared default language (I18N-STR-06). NEVER render an empty string, `null` or `undefined`: a blank button or heading cannot be understood. A raw key (`button.save`) or a marker (`[MISSING: button.save]`) is for development; in production it is the last resort. The signal can be a log entry (`missingKeyHandler` with `saveMissing: true` in i18next, `onError` in react-intl) or a check in CI that compares the catalogs. The i18next handler runs only when no language has the key, so it does not report keys that fall back; `onError` in react-intl reports those too.

**Code patterns to flag**:
- Untranslated keys saved as `""` that i18next shows as they are: `returnEmptyString: true`, the default below version 27
- i18next configuration with `returnNull: true` (silent null rendering — likely produces "undefined" or component crash downstream)
- react-intl `<IntlProvider>` with no `onError` handler and no check of the catalogs in CI (missing keys silently fall through to `defaultMessage` if present, OR to the key itself)
- i18next `missingKeyHandler` without `saveMissing: true` (it is never called)
- Custom translation function that catches the missing-key exception and returns `""` or the default English text without logging
- Custom translation function that returns `key` literally but doesn't fire any telemetry — visible to dev but no signal to translation pipeline
- Server-side render that responds with empty placeholder elements `<button></button>` when translation lookup misses (the empty button reaches production)

**Correct pattern**:
```typescript
// i18next
import i18next from "i18next";
i18next.init({
  fallbackLng: "en", // the declared default language (I18N-STR-06)
  returnEmptyString: false,
  returnNull: false,
  saveMissing: true, // needed for missingKeyHandler
  missingKeyHandler: (lngs, ns, key) => telemetry.warn("i18n.missing_key", { lngs, ns, key }),
  // marker for developers only
  ...(import.meta.env.DEV && { parseMissingKeyHandler: (key: string) => `[MISSING: ${key}]` }),
});
```
```tsx
// react-intl
const app = (
  <IntlProvider
    locale={userLocale}
    defaultLocale="en"
    messages={messages}
    onError={(error) => telemetry.warn("i18n." + error.code.toLowerCase(), { message: error.message, locale: userLocale })}
  >
    <App />
  </IntlProvider>
);
```

**Quick-fix hint**: Configure your i18n library so that it (a) never returns empty strings or null, (b) reports every missing key, at run time or in CI, and (c) shows `[MISSING: key]` in development and the text of a parent locale or the default language in production.

**See also**: **I18N-STR-06** (this file, CLDR locale fallback chain) — STR-06 says which locales are consulted; STR-09 says that the user never gets a blank and that the team learns about the gap. **I18N-STR-01** (this file, translation-function discipline) — translation-function discipline produces the key-based lookup; STR-09 ensures the lookup's failure mode is observable rather than silent.

---

### I18N-STR-10: Message keys use stable namespaced identifiers — never embed presentation data or feature-prefix branding

**Severity**: MINOR
**Authority**: i18next documentation; W3C Internationalization
**Source**: https://www.i18next.com/principles/namespaces + https://www.w3.org/International/articles/text-reuse/ — verbatim W3C: "If in doubt as to whether a string is a good candidate for re-use, don't." This rule is for catalogs keyed by hand-written IDs. Keys generated from the source text are a valid choice too: FormatJS advises "against explicit IDs since it can cause collision" (https://formatjs.github.io/docs/getting-started/message-extraction).

**The rule**: In a catalog keyed by hand-written IDs, message keys MUST be stable namespaced identifiers describing the *semantic role* of the message (`button.save`, `dialog.delete_confirm.title`, `error.network.timeout`, `form.email.placeholder`) — NEVER embed: (a) presentation data (`button.blue_save`, `header.large_text`); (b) feature-flag or A/B-test branding (`button.save_v2`, `signup_flow_experiment_treatment_b`); (c) component-internal naming (`MyComponent.button_at_line_42`); (d) the actual English text as the key (`"Save changes"` as the key — collides on punctuation/casing changes; makes translation catalog brittle to copy-edits). Keys must survive UI redesigns (visual style changes shouldn't require renaming the key) AND A/B test rollouts (winning variant should adopt the canonical key, not the test-suffix key) AND component refactors (key shouldn't depend on which component owns the message). Convention: `<feature>.<surface>.<element>.<state?>` or similar role-based hierarchy.

**Code patterns to flag**:
- Keys carrying presentation styling: `t("button.blue_save")`, `t("header.large_text")`, `t("text.bold_warning")`
- Keys carrying A/B variant suffixes: `t("signup.button_v2")`, `t("hero.cta_experiment_b")`
- Keys carrying component-internal names: `t("CheckoutPage.SubmitButton.label")` (component name in key locks the key to that component name; refactor breaks the key)
- English source text used as a key in a catalog whose keys are IDs: `t("Save changes")` — copy-editing the English to "Apply changes" creates a new key and orphans the old translation

**Correct pattern**:
```typescript
// Keys that say what the message is for
t("form.email.label");
t("form.email.placeholder");
t("dialog.delete_account.title");
t("dialog.delete_account.confirm");
t("error.network.timeout");
t("nav.home");

// i18next namespaces
// translations/en/common.json: { "button.save": "Save", "button.cancel": "Cancel" }
// translations/en/checkout.json: { "title": "Checkout", "step.shipping": "Shipping" }
t("button.save", { ns: "common" });
t("step.shipping", { ns: "checkout" });
```
```jsx
// react-intl with a hand-written ID
<FormattedMessage id="dialog.delete_account.title" defaultMessage="Delete account?" />
```

**Quick-fix hint**: When introducing a new translation key, choose its name by asking "what semantic role does this message serve?" (button action, form field, dialog title, error category). Avoid coupling the key to (a) visual presentation, (b) experiment status, (c) implementing-component name, (d) source-text wording. Share a key only where the context is exactly the same: words that are equal in English can differ in another language.

**See also**: **I18N-STR-01** (this file, translation-function discipline) — STR-01 ensures strings ARE translatable; STR-10 ensures the keys ARE stable maintainable identifiers. **I18N-STR-05** (this file, no-concatenation discipline) — STR-05 ensures messages are single units; STR-10 ensures those single-unit keys are well-named. **MC-006** (`microcopy/buttons-ctas.md`, "Buttons start with verbs that describe the specific action") — when authoring the English source text for `button.save` / `button.delete` / `button.publish`, MC-006 governs the verb choice; I18N-STR-10 governs the key naming convention.
