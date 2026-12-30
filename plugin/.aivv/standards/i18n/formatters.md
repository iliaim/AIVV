# Internationalization — locale-aware formatters

Part of [.aivv/standards/i18n/](README.md) (I18N-FMT-NN). This subfile covers locale-aware code patterns for the Intl.* API family: date/time, number, currency, relative-time, list, and display-names formatters. Hardcoded format strings (`MM/DD/YYYY`, `$1,000.00`, `"3 hours ago"`) break for non-US locales; the Intl.* APIs delegate format decisions to CLDR locale data.

### I18N-FMT-01: Dates use `Intl.DateTimeFormat` with explicit locale (never hardcoded `MM/DD/YYYY` or `DD/MM/YYYY`)

**Severity**: MAJOR when a reader takes it for another date (`4/5` is 5 April in the US and 4 May in Europe) or cannot understand it, otherwise MINOR (`2026-04-05` means the same to everybody)
**Authority**: ECMAScript Intl.DateTimeFormat API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat — verbatim MDN regional-variation example: `new Intl.DateTimeFormat("en-US").format(date)` returns `"12/19/2012"`; `new Intl.DateTimeFormat("en-GB").format(date)` returns `"19/12/2012"` — the same calendar date renders in month-day-year vs day-month-year order per locale.

**The rule**: All user-visible dates MUST be formatted via `Intl.DateTimeFormat` (or equivalent locale-aware library like date-fns/format with `locale` option, dayjs with locale plugin, Luxon's localized formatting) with the user's locale explicitly passed. NEVER use: (a) hardcoded format strings like `"MM/DD/YYYY"` / `"DD/MM/YYYY"` / `"YYYY-MM-DD"` (US/EU/ISO conventions all wrong for someone); (b) `date.toLocaleDateString()` with no locale, if the code also runs on a server or the product has a language setting of its own (it uses the locale of the machine; in a page that runs only in the browser and has one language, that is the reader's own format and no defect); (c) string concatenation like `${date.getMonth()+1}/${date.getDate()}/${date.getFullYear()}` (forces US order globally); (d) `date.toString()` / `date.toDateString()` (English-only Saturday/Sat format). Use `dateStyle` shorthand (`"full"` / `"long"` / `"medium"` / `"short"`) for common cases; the granular `year`/`month`/`day` options for custom compositions. Always pass an explicit `timeZone` for timestamps representing absolute moments (otherwise the zone of the runtime applies, which on a server is not the user's). A default that a library gets once, such as `setDefaultOptions` in date-fns or `moment.locale()`, counts as a stated locale in the browser. On a server, all requests would share it.

**Code patterns to flag**:
- `date.toLocaleDateString()` with no locale argument, in code that also runs on a server or in a product with its own language setting
- `${month}/${day}/${year}` template literal forcing US format
- A date library with a fixed order: `format(date, "MMM dd, yyyy", { locale: de })` gives "Apr. 05, 2026", German words in American order. The localized tokens know the order: `P` and `PPP` in date-fns, `L` and `LL` in dayjs and moment
- `moment(date).format("MM/DD/YYYY")` — moment.js hardcoded English-format-string (moment is a legacy project in maintenance mode; migrate to Luxon/dayjs/date-fns)
- React component rendering `{order.createdAt.toISOString().slice(0, 10)}` as visible text (forces YYYY-MM-DD globally; fine in `datetime` and `value` attributes)
- Server-side date rendering that emits an English-format string into HTML before the client knows the user's locale
- A supported language that the browser has no data for: every `Intl` formatter then silently uses the browser's own language. Chromium 159 has none for Icelandic, Albanian, Irish, Maltese, Basque, Welsh, Georgian and Armenian, for example: `Intl.DateTimeFormat.supportedLocalesOf("is")` is empty there. Format on the server, or load the FormatJS polyfill with the data of that language

**Correct pattern**:
```typescript
// Native Intl.DateTimeFormat with explicit locale + timeZone
const formatter = new Intl.DateTimeFormat(userLocale, {
  dateStyle: "long",         // "December 19, 2012" (en-US) / "19 December 2012" (en-GB) / "19. Dezember 2012" (de-DE)
  timeZone: userTimeZone,    // the user's IANA zone, e.g. "America/New_York"
});
formatter.format(order.createdAt);

// Granular options when dateStyle shorthand doesn't fit
new Intl.DateTimeFormat(userLocale, {
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: userTimeZone,
  timeZoneName: "short",
}).format(order.createdAt);

// Cached per-locale formatter (construction is non-trivial — cache like Intl.Collator)
const formatters = new Map<string, Intl.DateTimeFormat>();
function getDateFormatter(locale: string, opts: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${JSON.stringify(opts)}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat(locale, opts));
  return formatters.get(key)!;
}
```

**Quick-fix hint**: Replace all hardcoded date-format-string patterns with `Intl.DateTimeFormat` (locale, options). The locale has the language of the texts and the region of the reader: `en-GB` for a British reader where the texts are `en`, because `en` alone gives American dates (`formatLocale` in I18N-FMT-10). Use `dateStyle` for common cases. Always pass `timeZone` when the date is a UTC timestamp representing an absolute moment. For server-side rendering, either pass the user's locale through to the server OR defer date rendering to the client.

**See also**: **I18N-STR-03** (`i18n/strings.md`, "Runtime `<html lang>` value matches the active user-language locale") — the locale passed to `Intl.DateTimeFormat` has the same language as `<html lang>`, so that month names fit the text around them. **I18N-STR-05** (same file, "Never concatenate translated fragments") — when a message embeds a formatted date (`"Order placed on {date}"`), use ICU `{date, date, long}` placeholders inside the single message rather than concatenating the formatted date with surrounding translated text.

---

### I18N-FMT-02: Numbers use `Intl.NumberFormat` with explicit locale (never hardcoded `1,000.00` or `1.000,00`)

**Severity**: MAJOR when a reader takes it for another number (`1,234` is less than 2 in German) or cannot read it, otherwise MINOR (`1234567` without separators)
**Authority**: ECMAScript Intl.NumberFormat API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat — verbatim MDN canonical purpose: "The `Intl.NumberFormat` object enables language-sensitive number formatting." Verbatim regional variation: German `de-DE` formats `123456.789` as `123.456,789` (period-thousands + comma-decimal); US English formats `3500` as `3,500` (comma-thousands); Indian English `en-IN` uses lakh/crore separators producing `1,23,456.789`; Arabic `ar-EG` uses Arabic digits `١٢٣٤٥٦٫٧٨٩`.

**The rule**: All user-visible numbers MUST be formatted via `Intl.NumberFormat` with the user's locale explicitly passed. Different locales use fundamentally different grouping and decimal separators: US/UK `1,000.00`; German `1.000,00`; French `1 000,00` (non-breaking space); Indian `1,00,000` (lakh grouping at 2-digit boundaries above thousand); Arabic in Egypt and Saudi Arabia `١٬٠٠٠٫٠٠` (Arabic-Indic digits + Arabic separators), but `1,000.00` for `ar` and `ar-AE`. Years, IDs, phone numbers and postcodes are not quantities: never group their digits. NEVER use: (a) `String(num)` or `${num}` template-literal which renders as `1000` (no grouping at all) or `1000.5` (period-decimal locked); (b) `num.toLocaleString()` with no locale, if the code also runs on a server or the product has a language setting of its own (it uses the locale of the machine); (c) manual `.replace()`-based formatting (`num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")` forces US grouping; doesn't handle Indian lakh, doesn't handle Arabic digits); (d) any library that doesn't take a `locale` parameter for number formatting.

**Code patterns to flag**:
- `num.toLocaleString()` with no locale argument, in code that also runs on a server or in a product with its own language setting
- String template `${count.toFixed(2)}` rendering money without locale-aware grouping/decimal
- Manual thousands-separator regex: `.replace(/\B(?=(\d{3})+(?!\d))/g, ",")` — forces US grouping
- Hardcoded period-decimal: `(num * 100).toFixed(2)` produces `1234.56` regardless of locale
- React/Vue component rendering a raw quantity such as `{stats.count}` to user — uses default toString (no grouping). Not for years, IDs, postcodes or counts that stay below 1,000
- Server-side number rendering that emits US-format strings before the client knows the user's locale

**Correct pattern**:
```typescript
// Native Intl.NumberFormat with explicit locale
const formatter = new Intl.NumberFormat(userLocale, {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
formatter.format(1234567.89);  // "1,234,567.89" (en-US) / "1.234.567,89" (de-DE) / "12,34,567.89" (en-IN)

// Compact-display for large numbers (e.g., social counters "1.2M views")
new Intl.NumberFormat(userLocale, {
  notation: "compact",
  compactDisplay: "short",
  maximumFractionDigits: 1,
}).format(1_234_567);  // "1.2M" (en-US) / "1,2 Mio." (de-DE) / "123.5万" (ja-JP)

// Cached per-locale formatter
const numberFormatters = new Map<string, Intl.NumberFormat>();
function getNumberFormatter(locale: string, opts: Intl.NumberFormatOptions) {
  const key = `${locale}|${JSON.stringify(opts)}`;
  if (!numberFormatters.has(key)) numberFormatters.set(key, new Intl.NumberFormat(locale, opts));
  return numberFormatters.get(key)!;
}
```

**Quick-fix hint**: Replace all manual number-formatting (template literals, `toLocaleString()` without locale, regex-based thousands-separator) with `Intl.NumberFormat` using the user's locale. Configure `minimumFractionDigits` / `maximumFractionDigits` for precision needs. Use `notation: "compact"` for large-number displays (counters, statistics). Cache formatters per locale + options tuple.

**See also**: **I18N-STR-02** (`i18n/strings.md`, "Pluralization must use CLDR-aware library") — when rendering a number alongside a pluralized noun (`"3 items"` / `"1 item"`), use the `Intl.PluralRules`-aware message with `Intl.NumberFormat`-formatted count; don't concatenate raw `count + " " + (count === 1 ? "item" : "items")`. **I18N-FMT-03** (this file, currency) — currency uses `Intl.NumberFormat` with `style: "currency"`; sibling pattern with currency-specific options.

---

### I18N-FMT-03: Currency uses `new Intl.NumberFormat(locale, { style: "currency", currency })` (never hardcoded `$` prefix or assumed-USD display)

**Severity**: MAJOR when a reader takes it for another amount or another currency, otherwise MINOR (the sign stands on the unusual side)
**Authority**: ECMAScript Intl.NumberFormat API — currency style (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat/NumberFormat — verbatim MDN: "There is no default value; if the `style` is `\"currency\"`, the `currency` property must be provided. It is normalized to uppercase." Verbatim locale-placement variation: German `de-DE` with EUR formats `3500` as `"3.500,00 €"` (symbol AFTER number); US English with USD formats `3500` as `"$3,500.00"` (symbol BEFORE number).

**The rule**: All user-visible currency values MUST be formatted via `new Intl.NumberFormat(locale, { style: "currency", currency })` with the user's locale and the price's ISO 4217 code. NEVER use: (a) hardcoded `$` prefix (`$${price.toFixed(2)}` forces USD-display globally, wrong for non-US currencies + wrong symbol-placement for non-English locales); (b) currency-symbol concatenation (`"€" + amount` forces EUR-display + symbol-before-number which is wrong for de-DE which puts € after); (c) `toLocaleString()` with style-currency but no locale, if the code also runs on a server or the product has a language setting of its own; (d) `Intl.NumberFormat` with `style: "currency"` but no `currency` option (TypeError per the API spec); (e) the options as the first argument, `Intl.NumberFormat({ style: "currency", currency })` (they are taken for the locale and ignored, so a plain number is printed); (f) ASSUMING the display currency matches the user's locale — currency is a property of the price (`USD`, `EUR`, `JPY`), locale is a property of the user (`en-US`, `de-DE`, `ja-JP`); the two are orthogonal. A Japanese user viewing a USD-priced product should see `"$50.00"` or `"50.00米ドル"` (depending on `currencyDisplay`), NOT `"¥50"` (locale-naïve display would swap the currency).

**Code patterns to flag**:
- `"$" + price.toFixed(2)` template — forces USD symbol + before-number placement
- `${price.toLocaleString()} ${currencyCode}` — emits raw number + appended code, missing locale-aware symbol-placement
- `Intl.NumberFormat({ style: "currency", currency }).format(amount)` — the options are taken for the locale and ignored: prints "3,500" without a symbol or an error
- Price-display component that takes a `price: number` prop with no `currency: string` prop, where prices in more than one currency exist
- E-commerce price-rendering that doesn't distinguish display-currency-rendering from underlying-price-currency (mixing locale + currency in a single state variable)
- `new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" })`, in code that also runs on a server or in a product with its own language setting

**Correct pattern**:
```typescript
// Price is { amount: number, currency: "USD" | "EUR" | "JPY" | ... }
// User locale is separate (the user's chosen language/region)
function formatPrice(price: { amount: number; currency: string }, userLocale: string): string {
  const formatter = new Intl.NumberFormat(userLocale, {
    style: "currency",
    currency: price.currency,  // ISO 4217 code (USD / EUR / JPY / CNY / ...)
    // currencyDisplay: "symbol" (default) | "code" | "name" | "narrowSymbol"
  });
  return formatter.format(price.amount);
}

// Examples:
formatPrice({ amount: 3500, currency: "USD" }, "en-US");  // "$3,500.00"
formatPrice({ amount: 3500, currency: "USD" }, "de-DE");  // "3.500,00 $" (USD-symbol, German number format)
formatPrice({ amount: 3500, currency: "EUR" }, "de-DE");  // "3.500,00 €"
formatPrice({ amount: 3500, currency: "JPY" }, "ja-JP");  // "￥3,500" (no decimal places — JPY default)

// currencyDisplay variants
new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", currencyDisplay: "code" }).format(3500);
// "USD 3,500.00"
new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", currencyDisplay: "name" }).format(3500);
// "3,500.00 US dollars"
```

**Quick-fix hint**: Replace every hardcoded `$` / `€` / `¥` prefix with `new Intl.NumberFormat(locale, { style: "currency", currency })`: the user's locale AND the price's currency code. The currency code is a property of the price (data), not a derivation from the user's locale. For multi-currency apps (e.g., e-commerce serving prices in seller's currency), every price object carries its own currency code; the user's locale only affects symbol placement + number formatting around the value.

**See also**: **I18N-FMT-02** (this file, "Numbers use `Intl.NumberFormat`") — currency is a specialization of number formatting (`style: "currency"`); same locale-aware grouping/decimal/digit-system rules apply on top of the currency-specific symbol/code/name display. **DP-PRICE-01..12** (`dark-patterns/pricing.md`) — pricing manipulation patterns (drip pricing, fake anchors, hidden fees) intersect with currency-display correctness; getting `Intl.NumberFormat` currency right is the i18n baseline; DP-PRICE-* covers the manipulation-pattern axis on top.

---

### I18N-FMT-04: Relative time uses `Intl.RelativeTimeFormat` (never hardcoded "3 hours ago" / "in 2 days" English phrasing)

**Severity**: MAJOR
**Authority**: ECMAScript Intl.RelativeTimeFormat API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/RelativeTimeFormat — verbatim MDN canonical purpose: "The `Intl.RelativeTimeFormat` object enables language-sensitive relative time formatting." The method is `relativeTimeFormat.format(value, unit)`, where `unit` is one of `year`/`quarter`/`month`/`week`/`day`/`hour`/`minute`/`second`. `numeric: "auto"` may return locale-specific words like "yesterday" instead of "1 day ago"; `style: "long"/"short"/"narrow"` controls verbosity.

**The rule**: All user-visible relative-time displays (`"3 hours ago"`, `"in 2 days"`, `"yesterday"`, `"last week"`) MUST be formatted via `Intl.RelativeTimeFormat` with the user's locale explicitly passed. NEVER use: (a) hardcoded English templates (`${diff} ${diff === 1 ? "hour" : "hours"} ago` — locks to English + violates I18N-STR-02 pluralization); (b) date-fns `formatDistanceToNow()` without `locale` option (defaults to English); (c) moment.js `.fromNow()` with `moment.locale("en")` baked in; (d) string-concatenated relative time (`"posted " + diff + " hours ago"` — three drift surfaces: English word "posted", English direction "ago", English pluralization). Negative values produce past tense (`"3 hours ago"`), positive values produce future tense (`"in 3 hours"`); the API handles direction automatically per locale. `numeric: "auto"` prints calendar words where the locale has them ("yesterday", "last year", Spanish "pasado mañana"). They are right only if whole calendar days, months or years were counted in the reader's time zone: 23 hours ago can still be today. For elapsed time use `"always"`, the default ("1 day ago").

**Code patterns to flag**:
- `${hoursAgo} hours ago` template — hardcoded English phrasing
- `relativeDate.toString() + " ago"` — concatenated direction word
- `date-fns/formatDistanceToNow(date)` with no `{ locale: dateFnsLocale }` option and no `setDefaultOptions({ locale })`
- `moment(date).fromNow()` where nothing sets `moment.locale()`: English
- `numeric: "auto"` with days, weeks, months or years taken from a difference in milliseconds: says "yesterday" about an event of the same day
- Conditional English phrasing: `if (diff < 60) return diff + "s ago"; else if ...` — English unit abbreviations + word order locked
- Custom helper function `formatTimeAgo(date)` that hardcodes English

**Correct pattern**:
```typescript
const rtf = new Intl.RelativeTimeFormat(userLocale);

// Negative for past, positive for future
rtf.format(-3, "hour");    // "3 hours ago" (en) / "vor 3 Stunden" (de) / "hace 3 horas" (es)
rtf.format(3, "hour");     // "in 3 hours" (en) / "in 3 Stunden" (de) / "dentro de 3 horas" (es)
rtf.format(-1, "day");     // "1 day ago" (en). With numeric: "auto" it would be "yesterday"

// Helper that picks the largest meaningful unit
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60], ["minute", 60], ["hour", 24], ["day", 7], ["week", 4.34524], ["month", 12],
];
function relativeTimeFrom(date: Date, locale: string, now = new Date()): string {
  // "auto" only for seconds, where 0 becomes "now". With days it would say "yesterday" about this morning
  const format = (value: number, unit: Intl.RelativeTimeFormatUnit) =>
    new Intl.RelativeTimeFormat(locale, { numeric: unit === "second" ? "auto" : "always" }).format(Math.round(value), unit);
  let value = (date.getTime() - now.getTime()) / 1000;
  for (const [unit, size] of STEPS) {
    // compare the rounded value, or 59.7 minutes becomes "60 minutes ago"
    if (Math.abs(Math.round(value)) < size) return format(value, unit);
    value /= size;
  }
  return format(value, "year");
}
```

**Quick-fix hint**: Replace hardcoded English relative-time templates with `Intl.RelativeTimeFormat` using the user's locale. Use `numeric: "auto"` ("yesterday", "last week") only for a difference that was counted in calendar days, weeks or months of the reader's time zone. Pass negative values for past, positive for future. Cache the formatter per (locale, options).

**See also**: **I18N-FMT-01** (this file, `Intl.DateTimeFormat`) — sibling Intl-API formatter for ABSOLUTE timestamps; FMT-04 covers RELATIVE displays. Use FMT-04 when the time-since-now is the salient information ("3h ago"); use FMT-01 when the absolute moment matters ("Dec 19, 2012 3:00 PM"). **I18N-STR-02** (`i18n/strings.md`, CLDR pluralization) — `Intl.RelativeTimeFormat` handles per-locale pluralization automatically (no need for separate `Intl.PluralRules` integration); ensures FMT-04 outputs `"3 hours ago"` (en plural) vs `"hace 3 horas"` (es) without manual plural-form selection.

---

### I18N-FMT-05: Joining lists of items uses `Intl.ListFormat` (never hardcoded `", "` + English `"and"` / `"or"`)

**Severity**: MINOR (MAJOR when an English "and" or "or" stands in a text of another language)
**Authority**: ECMAScript Intl.ListFormat API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/ListFormat — verbatim MDN canonical purpose: "The `Intl.ListFormat` object enables language-sensitive list formatting." Verbatim MDN locale-variation examples: `new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" }).format(["Motorcycle", "Bus", "Car"])` returns `"Motorcycle, Bus and Car"` (en-GB convention is no Oxford comma); `new Intl.ListFormat("de", { style: "short", type: "disjunction" }).format(["Motorcycle", "Bus", "Car"])` returns `"Motorcycle, Bus oder Car"` (German `oder` as locale-appropriate "or").

**The rule**: All user-visible lists of items joined into prose (`"alice, bob, and charlie"` / `"red, green, or blue"` / `"5 ft 9 in"` as a unit-style list) MUST be formatted via `Intl.ListFormat` with the user's locale. NEVER use: (a) hardcoded `items.join(", ")` for prose lists (no conjunction; no locale-aware final-separator); (b) manual final-separator logic: `items.slice(0, -1).join(", ") + " and " + items[items.length - 1]` — locks "and" English, locks no-Oxford-comma decision, locks Latin-script comma; (c) i18n message with `{names}` placeholder fed a `.join(", ")` string (the joined string itself isn't locale-aware). `Intl.ListFormat` handles: locale-appropriate conjunction word ("and" / "und" / "y"; Japanese has none); locale-appropriate separators (Latin "," vs Chinese "、" vs Arabic "و" before each further item); Oxford-comma convention per locale (US English Oxford-yes vs UK English Oxford-no); `type: "conjunction"` ("A, B, and C") vs `"disjunction"` ("A, B, or C") vs `"unit"` (measurements, "5 ft, 9 in").

**Code patterns to flag**:
- `items.join(", ")` for user-visible prose lists (no conjunction; no locale awareness)
- Manual conjunction stitching: `items.length === 1 ? items[0] : items.slice(0, -1).join(", ") + " and " + items[items.length-1]`
- Conditional final-separator logic with hardcoded English ("and" / "or") + hardcoded Oxford-comma decision
- i18n message `t("posted_by", { names: authors.join(", ") })` — the join itself isn't locale-aware
- Custom `formatList()` helper that hardcodes English conjunction words

**Correct pattern**:
```typescript
// Conjunction list ("A, B, and C")
const conjunctionFormatter = new Intl.ListFormat(userLocale, { style: "long", type: "conjunction" });
conjunctionFormatter.format(["Alice", "Bob", "Charlie"]);
// en-US: "Alice, Bob, and Charlie" (Oxford comma)
// en-GB: "Alice, Bob and Charlie" (no Oxford comma)
// de:    "Alice, Bob und Charlie"
// es:    "Alice, Bob y Charlie"
// ja:    "Alice、Bob、Charlie"

// Disjunction list ("A, B, or C")
new Intl.ListFormat(userLocale, { type: "disjunction" }).format(["red", "green", "blue"]);
// en: "red, green, or blue" / de: "red, green oder blue" / es: "red, green o blue"

// Unit list, used with Intl.NumberFormat unit-formatting
new Intl.ListFormat(userLocale, { type: "unit", style: "narrow" }).format(["5 ft", "9 in"]);
// en: "5 ft 9 in" (narrow) / "5 ft, 9 in" (short and long)
```

**Quick-fix hint**: Replace every `items.join(", ")` / manual-conjunction-stitching pattern for user-visible prose with `new Intl.ListFormat(locale, { style, type })`. Choose `type: "conjunction"` for "and" lists, `"disjunction"` for "or" lists, `"unit"` for measurement-unit composition. Use `style: "long"` for normal prose, `"narrow"` for space-constrained UI.

**See also**: **I18N-STR-05** (`i18n/strings.md`, "Never concatenate translated fragments") — list-joining via `.join()` is a special case of fragment concatenation; FMT-05 covers the locale-aware composition primitive. When the list appears within an ICU MessageFormat string, use `{names}` placeholder fed with the `Intl.ListFormat`-formatted result — keeps the surrounding message single-unit per STR-05 + the list itself locale-aware per FMT-05.

---

### I18N-FMT-06: Language / region / script / currency display-names use `Intl.DisplayNames` (never hardcoded English "German" / "France" / "Latin")

**Severity**: MAJOR
**Authority**: ECMAScript Intl.DisplayNames API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DisplayNames — verbatim MDN canonical purpose: "The `Intl.DisplayNames` object enables the consistent translation of language, region and script display names." The same code `"de"` gives `"German"` with the locale `en`, `"Deutsch"` with `de` and `"allemand"` with `fr`. Language pickers: https://www.w3.org/International/questions/qa-navigation-select — verbatim W3C: "Instead of including a link on the pull-down menu to a translation that reads, for example, "French" the link should read "français"".

**The rule**: All user-visible display names for languages (`"German"` / `"Deutsch"` / `"allemand"`), regions/countries (`"United States"` / `"États-Unis"` / `"Vereinigte Staaten"`), scripts (`"Latin"` / `"Lateinisch"`), and currency names (`"US Dollar"` / `"dólar estadounidense"`) MUST be rendered via `Intl.DisplayNames` with the user's locale + the appropriate `type` option — NEVER hardcoded English names. A language picker is different: it shows each language in its own name and script ("Deutsch", "français", "العربية"), so that people find theirs even on a page they cannot read. A written list of these names is right there, and safer than asking the browser, which has no data for some languages (Chromium 159 says "Icelandic" instead of "íslenska"). The `type` option accepts `"language"` / `"region"` / `"script"` / `"currency"` / `"calendar"` / `"dateTimeField"` — each maps the corresponding code (`"de"` / `"US"` / `"Latn"` / `"USD"` / `"gregory"` / `"day"`) to its display name in the requested locale.

**Code patterns to flag**:
- Language picker that shows every language in English or in the current UI language, not in its own name: `["English", "German", "French", "Spanish", ...]`
- Country-selector with hardcoded English country names: `["United States", "Germany", "France", ...]`
- Region/state picker that translates the city names but leaves country names in English
- Currency-display alongside amount that hardcodes English currency name: `"50 US Dollars"` (in fr-FR: "50,00 dollars des États-Unis")
- Calendar-system display ("Gregorian") hardcoded English when used in date-picker UI showing alternate calendar systems

**Correct pattern**:
```jsx
// Language picker: each language in its own name, marked with its own lang
const LANGUAGES = { en: "English", de: "Deutsch", fr: "français", ar: "العربية", is: "íslenska" };
function LanguagePicker({ label, currentLocale, onChange }) {
  return (
    <select aria-label={label} value={currentLocale} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(LANGUAGES).map(([tag, ownName]) => (
        <option key={tag} value={tag} lang={tag}>{ownName}</option>
      ))}
    </select>
  );
}

// Country picker: names in the user's UI locale
const regionNames = new Intl.DisplayNames([userLocale], { type: "region" });
regionNames.of("US");  // "United States" (en) / "Vereinigte Staaten" (de) / "États-Unis" (fr)

// Currency name display
const currNames = new Intl.DisplayNames([userLocale], { type: "currency" });
currNames.of("USD");  // "US Dollar" (en) / "US-Dollar" (de) / "dollar des États-Unis" (fr)

// Script display
const scriptNames = new Intl.DisplayNames([userLocale], { type: "script" });
scriptNames.of("Latn");  // "Latin" (en) / "Lateinisch" (de)
```

**Quick-fix hint**: Replace lists of language, region, script or currency names that are written in one language with `new Intl.DisplayNames(userLocale, { type }).of(code)` lookups. A language picker keeps a written list of own names. Node knows them too: `new Intl.DisplayNames([code], { type: "language" }).of(code)`. Cache the DisplayNames instance per (locale, type) tuple.

**See also**: **I18N-FMT-01** (this file, `Intl.DateTimeFormat`) — sibling Intl-API formatter; FMT-06 covers the orthogonal display-name surface (language/region/script/currency/calendar codes → user-locale names). **I18N-STR-03** (`i18n/strings.md`, runtime `<html lang>` correctness) — the locale passed to `Intl.DisplayNames` should match `<html lang>` to keep display names consistent with the rendered language context.

---

### I18N-FMT-07: Text segmentation (grapheme/word/sentence) uses `Intl.Segmenter` (never `String.prototype.split(" ")` or per-character iteration)

**Severity**: MAJOR when readers of a supported language get wrong results, such as one single word for a whole Japanese or Thai sentence, otherwise MINOR (an emoji cut in half)
**Authority**: ECMAScript Intl.Segmenter API (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter — verbatim MDN canonical purpose: "The `Intl.Segmenter` object enables locale-sensitive text segmentation, enabling you to get meaningful items (graphemes, words or sentences) from a string." Verbatim MDN failure-mode statement: "If we were to use `String.prototype.split(" ")` to segment a text in words, we would not get the correct result if the locale of the text does not use whitespaces between words (which is the case for Japanese, Chinese, Thai, Lao, Khmer, Myanmar, etc.)."

**The rule**: When code needs to count, iterate, truncate, search, or otherwise split user-facing text by graphemes / words / sentences, it MUST use `Intl.Segmenter` with the user's locale — NEVER `string.split(" ")` for words, `string.length` for character count, `Array.from(string)` for "characters", or naïve per-character iteration via `for (const ch of string)`. The defects this rule prevents: (a) `string.split(" ")` returns `["吾輩は猫である。名前はたぬき。"]` (one element) for Japanese — no whitespace, no segmentation; (b) `string.length` counts UTF-16 code units, not grapheme clusters — `"👨‍👩‍👧‍👦".length` is 11 (family emoji is ZWJ-joined 4 emoji), should be 1; (c) `for (const ch of "👨‍👩‍👧‍👦")` iterates 7 code points (still wrong for grapheme count); (d) word-aware truncation `"Hello world".slice(0, 5) + "..."` works for English but produces `"こんに..."` mid-word for Japanese. **A counter next to a limit counts in the unit of that limit:** `maxlength` counts like `.length`, and X counts every emoji as 2. Count graphemes only where no such limit exists, or the counter says 140 of 280 while the field takes nothing more.

**Code patterns to flag**:
- `string.split(" ")` for word-counting / word-iteration on user-text
- `string.length` shown to users as the number of characters, where no limit counts in the same way. Next to `maxlength` it is right
- `Array.from(string).length` claiming to handle emoji (still wrong for ZWJ sequences + variation selectors)
- Truncation logic `string.slice(0, N) + "..."` that risks splitting mid-grapheme (especially with emoji + combining marks) or mid-word (CJK)
- Search/highlight logic that uses regex `.{1}` or `[\u0000-\uFFFF]` (BMP-only, breaks for emoji)
- Reverse-text features using `string.split("").reverse().join("")` (breaks all combining sequences)

**Correct pattern**:
```typescript
// Character count for people, where no limit counts in another unit
const graphemeSeg = new Intl.Segmenter(userLocale, { granularity: "grapheme" });
function graphemeCount(s: string): number {
  return Array.from(graphemeSeg.segment(s)).length;
}
graphemeCount("👨‍👩‍👧‍👦");  // 1 (family emoji is one grapheme)
graphemeCount("café");        // 4 (even if é is encoded as e + combining-acute)

// Word-aware iteration (works for CJK + space-delimited)
const wordSeg = new Intl.Segmenter(userLocale, { granularity: "word" });
for (const seg of wordSeg.segment(text)) {
  if (seg.isWordLike) console.log(seg.segment);
}

// Truncation that keeps graphemes whole. It can cut a word: add up "word" segments to avoid that
function truncateGraphemes(s: string, maxGraphemes: number, locale: string): string {
  const seg = new Intl.Segmenter(locale, { granularity: "grapheme" });
  const graphemes = Array.from(seg.segment(s));
  if (graphemes.length <= maxGraphemes) return s;
  return graphemes.slice(0, maxGraphemes).map(g => g.segment).join("") + "…";
}
```

**Quick-fix hint**: For any user-text iteration / counting / truncation / splitting, use `Intl.Segmenter` with the user's locale + appropriate granularity (`grapheme` / `word` / `sentence`). Cache the segmenter per (locale, granularity). For server-side or polyfill contexts (Intl.Segmenter is Baseline since April 2024 — older runtimes need a polyfill), the `Intl.Segmenter` polyfill from FormatJS works for graphemes. It does not find the words of Thai, Lao, Khmer, Burmese or Chinese.

**See also**: **I18N-STR-08** (`i18n/strings.md`, accent-insensitive search) — search/comparison primitives benefit from segmenter awareness when matching across grapheme boundaries (e.g., emoji-sequence matching). **I18N-FMT-01** (this file, `Intl.DateTimeFormat`) — sibling locale-aware Intl-API; both rely on user's locale for correctness.

---

### I18N-FMT-08: Locale tag handling uses `Intl.Locale` for canonical BCP 47 manipulation (never substring-based parsing)

**Severity**: MINOR (MAJOR when readers get another language or region because of it)
**Authority**: ECMAScript Intl.Locale API (MDN canonical reference); BCP 47 language-tag standard (RFC 5646)
**Source**: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Locale — verbatim MDN canonical purpose: "The `Intl.Locale` object is a standard built-in property of the Intl object that represents a Unicode locale identifier." MDN canonical motivation (paraphrased from non-contiguous source paragraphs): the `Intl.Locale` object was created to allow for easier manipulation of Unicode locales; adding a Locale class adds ease of parsing and manipulating the language, script, and region, as well as extension tags.

**The rule**: Code that parses, normalizes, compares, or manipulates locale tags (`"en-US"`, `"zh-Hant-HK"`, `"pt-BR-u-ca-gregory"`) MUST use `Intl.Locale` rather than substring parsing or hardcoded splits. The one safe split is `tag.split("-")[0]` for the language. Substring-based locale parsing breaks for: (a) extension tags (`"en-US-u-ca-buddhist"` — the `-u-ca-buddhist` Unicode extension carries calendar override); (b) script subtag presence-or-absence (`"zh-Hant"` vs `"zh-Hant-HK"` — script may or may not appear between language and region); (c) letter case (`"en-us"` vs canonical `"en-US"`; tags are case-insensitive); (d) maximize/minimize equivalence (`"en"` and `"en-Latn-US"` represent the same locale per CLDR but compare unequal as strings). `Intl.Locale` provides `.language`/`.region`/`.script`/`.calendar`/`.numberingSystem`/`.hourCycle` accessors + `.maximize()` / `.minimize()` methods for canonicalization. It throws a RangeError for `en_US`, `i-klingon`, `sgn-BE-FR` and other malformed or old irregular tags: replace `_` with `-` first, and catch the error for tags that come from outside.

**Code patterns to flag**:
- `locale.split("-")[1]` to extract region (assumes region is at index 1 — wrong when script subtag is present)
- `locale === "en-US"` on a tag that was not canonicalised (`"en-us"` and `"en_US"` do not match)
- Hardcoded locale-to-language map (`{"en-US": "en", "pt-BR": "pt", ...}` — duplicates CLDR data)
- Regex parsing of BCP 47 tags (`/^([a-z]{2})-([A-Z]{2})$/` — assumes 2-letter-language + 2-letter-region; breaks for `"zh-Hant"`, `"sr-Latn-RS"`, etc.)
- Underscore-vs-hyphen locale tag confusion (`navigator.language` returns hyphen-separated; some libraries return underscore-separated; no canonicalization layer)

**Correct pattern**:
```typescript
// Parse + normalize locale tag
const locale = new Intl.Locale("zh-Hant-HK-u-ca-buddhist");
locale.language;        // "zh"
locale.script;          // "Hant"
locale.region;          // "HK"
locale.calendar;        // "buddhist" (from -u-ca-buddhist extension)
locale.toString();      // "zh-Hant-HK-u-ca-buddhist" (canonical form)

// Maximize: fill in missing subtags via CLDR likely-subtags
new Intl.Locale("en").maximize().toString();   // "en-Latn-US"
new Intl.Locale("zh-HK").maximize().toString(); // "zh-Hant-HK"

// Minimize: remove subtags that match likely-subtag defaults
new Intl.Locale("en-Latn-US").minimize().toString();  // "en"
new Intl.Locale("zh-Hant-HK").minimize().toString();   // "zh-HK"

// Canonical locale comparison
function localesMatch(a: string, b: string): boolean {
  return new Intl.Locale(a).maximize().toString() === new Intl.Locale(b).maximize().toString();
}
localesMatch("en", "en-US");           // true (en maximizes to en-Latn-US; en-US maximizes to en-Latn-US)
localesMatch("zh-Hant", "zh-HK");      // false (zh-Hant maximizes to zh-Hant-TW)
```

**Quick-fix hint**: Replace every substring-based locale-tag parse with `new Intl.Locale(tag).<accessor>`. Use `.maximize()` before comparing two locale tags to test semantic equivalence. Validate `.region` / `.script` presence via `?.` optional-chain — some tags don't carry one or both. Note: `Intl.Locale` is Baseline since September 2020; older runtimes need the FormatJS polyfill.

**See also**: **I18N-STR-03** (`i18n/strings.md`, runtime `<html lang>` correctness) — the `<html lang>` value should be canonicalized via `Intl.Locale` before write to ensure consistent BCP 47 form. **A11Y-072** (`accessibility/document-language.md`, "Keep `lang` values short; add a region or script only where it matters") — A11Y-072 says which subtags to write; FMT-08 says how to parse and compare them.

---

### I18N-FMT-09: Store moments in UTC and show them in the user's IANA time zone; keep calendar dates and future local times as they are

**Severity**: MAJOR
**Authority**: W3C Working with Time and Time Zones; ECMAScript Date specification (MDN canonical reference); IANA Time Zone Database
**Source**: https://www.w3.org/TR/timezone/ (past events, future events, calendar dates) + https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date — verbatim MDN canonical: "A JavaScript date is fundamentally specified as the time in milliseconds that has elapsed since the [epoch]... This timestamp is _timezone-agnostic_ and uniquely defines an instant in history." Verbatim coupling issue (MDN `**Note:**` callout): "**Note:** While the time value at the heart of a Date object is UTC, the basic methods to fetch the date and time or its components all work in the local (i.e., host system) time zone and offset."

**The rule**: What to store depends on what the value is:
- **A moment that has happened** (order created, message sent): UTC in ISO 8601 with `Z` (`"2026-05-14T16:34:21.234Z"`), in the database, in API payloads and in logs. NEVER a local time without a zone (`"2026-05-14 16:34:21"`): each program that parses it assumes its own zone.
- **A calendar date** (birthday, due date, holiday): a plain date (`"2026-05-14"`), without a time or a zone.
- **A future event at a local time** (appointment, meeting): the local time and its IANA zone. Zone rules can change before the event, and a UTC value stored today would then be wrong.

Show moments with `Intl.DateTimeFormat` and the user's IANA `timeZone` (`"America/New_York"`, `"Asia/Tokyo"`), NEVER with `.getDate()`, `.getDay()` or `.getHours()` in code that also runs on a server, or where users choose their time zone: those use the zone of the runtime, which is the server's during server rendering and the device's in the browser. The time zone is a setting of its own: a locale such as `en-US` does not tell it.

**Code patterns to flag**:
- `date.getHours()` / `.getDate()` / `.getDay()` for display, in code that also runs on a server or in a product with a time zone setting
- `new Date("2026-05-14 16:34:21")` parsing TZ-naïve string (silently re-anchors to local TZ; SSR vs CSR disagrees)
- Adding 86,400,000 ms to get "tomorrow": exactly 24 hours, so the clock time shifts when summer time starts or ends
- `date.setDate(date.getDate() + 1)` on a server: keeps the clock time in the server's zone, not in the user's
- Server-side date rendering using `new Date().toLocaleString()` without timezone (renders in server's TZ, not user's)
- Birthday or due date handled as a moment: `new Date("2026-05-14")` is midnight UTC, which local formatting shows as 13 May in the Americas
- Future appointment stored only as UTC
- Timezone-name strings sourced from `Date.prototype.getTimezoneOffset()` (only gives minute offset, not IANA name; doesn't round-trip)

**Correct pattern**:
```typescript
// A moment: stored in UTC, shown in the user's zone
const orderCreatedAt = "2026-05-14T16:34:21.234Z";
new Intl.DateTimeFormat(userLocale, {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: userTimeZone,  // e.g. "America/New_York", from the user's settings
}).format(new Date(orderCreatedAt));

// A calendar date: stored as a plain date; "UTC" only keeps the day from shifting
new Intl.DateTimeFormat(userLocale, { dateStyle: "long", timeZone: "UTC" }).format(new Date("1990-05-14"));

// A future event: stored as local time and zone
const appointment = { local: "2027-03-14T09:00", timeZone: "Europe/Berlin" };

// The same with a library
import { formatInTimeZone } from "date-fns-tz";
formatInTimeZone(new Date(orderCreatedAt), userTimeZone, "PPpp", { locale: dateFnsLocale });

import { DateTime } from "luxon";
DateTime.fromISO(orderCreatedAt).setZone(userTimeZone).setLocale(userLocale).toLocaleString(DateTime.DATETIME_FULL);
DateTime.fromISO(appointment.local, { zone: appointment.timeZone }).toUTC();

// Same clock time on the next day in the user's zone, also when summer time starts
DateTime.fromISO(orderCreatedAt).setZone(userTimeZone).plus({ days: 1 });
```

**Quick-fix hint**: Show moments through `Intl.DateTimeFormat(locale, { timeZone })` instead of `get*()` calls. Store UTC for things that happened, plain dates for calendar dates, and local time plus IANA zone for future events. At the API boundary, reject a moment that has no `Z` or offset. Store the IANA zone (`"America/New_York"`) per user; until the user chooses one, use the device's: `Intl.DateTimeFormat().resolvedOptions().timeZone`.

**See also**: **I18N-FMT-01** (this file, `Intl.DateTimeFormat`) — FMT-01 enforces locale-aware date FORMATTING; FMT-09 covers which value to store and in which zone to show it. The two rules compose: every Intl.DateTimeFormat invocation in a multi-user app should pass both `locale` AND `timeZone`. **I18N-FMT-04** (this file, `Intl.RelativeTimeFormat`) — "3 hours ago" is the difference between two moments and needs no time zone. "Yesterday" does.

---

### I18N-FMT-10: Take the locale from the URL, then the user's saved choice, then `Accept-Language` or `navigator.languages` (never `navigator.language` alone)

**Severity**: MAJOR
**Authority**: RFC 9110 Section 12.5.4 Accept-Language; MDN navigator.languages
**Source**: https://www.rfc-editor.org/rfc/rfc9110.html#section-12.5.4 (Accept-Language); https://developer.mozilla.org/en-US/docs/Web/API/Navigator/languages (the user's languages in order of preference); https://developers.google.com/search/docs/specialty/international/managing-multi-regional-sites — verbatim Google: "Google recommends using different URLs for each language version of a page rather than using cookies or browser settings to adjust the content language on the page."

**The rule**: Locale-detection logic MUST resolve in this order: (1) **the locale in the URL** (`/ja/...`, `?lang=ja`), because the link names the page the user opened; (2) **the choice the user saved** in their account or settings; (3) **what the browser asks for**: on the server the `Accept-Language` header, parsed with its quality values (`en-US,en;q=0.9,fr;q=0.5`), in the browser the whole `navigator.languages` list; (4) **the app's declared default language**. Map each requested tag to a supported locale with a locale matcher, so that `es-MX` gets `es` and `zh-HK` gets `zh-Hant`. That is the locale of the texts and of `<html lang>`. Dates, numbers and money keep the region that the reader asked for: `en-GB` where the texts are `en`, because `en` alone means American formats. NEVER rely on: (a) `navigator.language` alone: it is only the first entry of `navigator.languages`; (b) IP geolocation: a region is not a language (an English-speaking American visiting Berlin doesn't suddenly want a German UI); (c) the language of the operating system alone.

**Code patterns to flag**:
- Client-side `const locale = navigator.language` as the sole locale source (ignores secondary preferences in `navigator.languages`)
- Server-side locale detection from `request.headers["accept-language"].split(",")[0]` (no quality-weight parsing; assumes first item is preferred regardless of `;q=`)
- IP-geolocation library used as the locale source (`ipapi.co` → country → locale; geographic ≠ linguistic)
- Locale-detection that doesn't persist explicit user preference (every login re-detects from headers; user-chosen locale forgotten)
- Public pages in several languages without a URL per language (locale kept only in `localStorage` or a cookie): a shared link opens in another language
- Requested tags compared with the supported list by equality (`supported.includes("es-MX")` misses `es`)
- The supported locale also used for dates and numbers, although it has no region: a British reader gets 5 April as `4/5`, a Mexican one gets `12.345,68`

**Correct pattern**:
```typescript
import { match } from "@formatjs/intl-localematcher";
import Negotiator from "negotiator";

// match() throws on "*" and on malformed tags such as "en_US"
const parse = (tag?: string) => { try { return new Intl.Locale(tag ?? ""); } catch { return undefined; } };
// language and script: "zh-TW" → "zh-Hant"
const written = (tag: Intl.Locale) => { const { language, script } = tag.maximize(); return `${language}-${script}`; };

// requested: best first
function resolveLocale(requested: (string | undefined)[], supported: string[], defaultLocale: string) {
  const tags = requested.map(parse).filter((tag) => tag !== undefined);
  const textLocale = match(tags.map(String), supported, defaultLocale); // for the texts and <html lang>
  const own = tags.find((tag) => tag.region && written(tag) === written(new Intl.Locale(textLocale)));
  return { textLocale, formatLocale: own ? own.toString() : textLocale }; // the second one for dates, numbers and money
}
const SUPPORTED = ["en", "es", "zh-Hans", "zh-Hant"];

// Server: URL, saved choice, then the Accept-Language header in order of quality
resolveLocale([req.params.locale, user?.preferredLocale, ...new Negotiator(req).languages()], SUPPORTED, "en");

// Browser: the whole list
resolveLocale([...navigator.languages], SUPPORTED, "en");

// textLocale: es-MX → es, en-GB → en, zh-HK → zh-Hant, zh-CN → zh-Hans, no match → en
// A close language also counts as a match (CLDR data): ca → es
// formatLocale: ["en", "en-GB"] → en-GB, ["es-MX"] → es-MX, ["ja-JP"] → en
```

**Quick-fix hint**: For client code, replace every `navigator.language` use with `navigator.languages` iteration (preference order). For server code, use a quality-weight-aware Accept-Language parser such as `negotiator`. Give public pages one URL per language; persist the user's locale choice; expose a locale-switcher in UI.

**See also**: **I18N-STR-06** (`i18n/strings.md`, "Locale fallback follows CLDR parents, then the app's declared default language") — FMT-10 picks the locale; STR-06 covers what is shown when a translation is missing from it. **I18N-FMT-08** (this file, `Intl.Locale` canonical handling) — how to parse and compare the tags.
