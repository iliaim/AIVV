# Internationalization — RTL safety + bidi text

Part of [.aivv/standards/i18n/](README.md) (I18N-RTL-NN). This subfile covers RTL (right-to-left) locale safety + bidi (bidirectional) text handling. Languages written right to left include Arabic, Hebrew, Persian, Urdu, Pashto, Yiddish, Uyghur, Central Kurdish, Sindhi and Dhivehi. RTL safety failures range from cosmetic (misaligned UI) to functional (icons pointing the wrong direction, text spilling into wrong-direction columns).

### I18N-RTL-01: `<html dir="rtl">` is set when the active locale is RTL (auto-mirror entry-point)

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: HTML `dir` global attribute (MDN canonical reference)
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir — verbatim MDN inheritance behavior: "If an element has no `dir` attribute, it generally inherits the direction of its parent element, or the host if the parent node is a `ShadowRoot`." Verbatim semantic emphasis: "As the directionality of the text is semantically related to its content and not to its presentation, it is recommended that web developers use this attribute instead of the related CSS properties when possible."

**The rule**: When the active user locale is RTL, the root `<html>` element MUST carry `dir="rtl"`. The script decides, not the language alone: `ar`, `he`, `fa`, `ur`, `ps`, `yi`, `dv`, `ug`, `ckb` and `sd` are RTL, and so are `pa-Arab` and `uz-Arab`; `sd-Deva` is not. The `dir` attribute is the AUTO-MIRRORING ENTRY-POINT for the entire document — it propagates via inheritance to every descendant element, flips CSS logical properties (per I18N-RTL-02), reverses native form-control alignment, and aligns text per Unicode's bidi algorithm. Hardcoded `<html dir="ltr">` or omitted `dir` (defaults to ltr) breaks every RTL user's layout: text aligns left instead of right, scroll positions originate from the wrong edge, form controls misalign, and bidi-text rendering applies wrong base direction. SPAs must update `document.documentElement.dir` on locale change atomically with `lang` updates (per I18N-STR-03 lang-attribute discipline). The `dir="auto"` value is appropriate only for user-generated content where the base direction is unknown — never for the document root in a multilingual app where the user's locale is known.

**Code patterns to flag**:
- HTML template with static `<html>` (no dir attribute) in an app that offers an RTL locale
- Static `<html dir="ltr">` shipped in `_document.tsx` / `index.html` with no per-request override for RTL users
- Multilingual SPA where the locale-switcher changes UI text + `lang` but NOT `dir`
- Locale-routing app (`/ar/...`, `/he/...`) that doesn't set `dir="rtl"` for RTL routes
- Component-level `dir="rtl"` set on individual sections instead of the root (works for isolated bidi content per I18N-RTL-03, but should NOT replace root-level `dir` for RTL-locale documents)

**Correct pattern**:
```tsx
// Server-side rendering (Next.js)
// pages/_document.tsx
import { Html, type DocumentProps } from "next/document";
const RTL_SCRIPTS = new Set(["Arab", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg", "Mand", "Samr"]);
function getDir(locale: string): "ltr" | "rtl" {
  const { script } = new Intl.Locale(locale).maximize(); // adds the usual script: "ar-EG" → Arab, "ckb" → Arab
  return script && RTL_SCRIPTS.has(script) ? "rtl" : "ltr";
}
export default function Document({ locale = "en" }: DocumentProps) {
  return <Html lang={locale} dir={getDir(locale)}>...</Html>;
}

// Client-side locale change (vanilla)
function setLocale(newLocale: string) {
  document.documentElement.lang = newLocale;  // per I18N-STR-03
  document.documentElement.dir = getDir(newLocale);  // I18N-RTL-01
  i18n.changeLanguage(newLocale);
}
```

**Quick-fix hint**: Bind `<html dir>` to the current locale and derive it from the script (`getDir` above); a list of languages misses `ar-EG`, `ckb` or `pa-Arab`. Pair with `<html lang>` updates per I18N-STR-03 (set both atomically on locale change in SPAs). For SSR, render the correct `dir` server-side based on the request locale.

**See also**: **I18N-STR-03** (`i18n/strings.md`, "Runtime `<html lang>` value matches the active user-language locale") — sibling document-root attribute discipline; `lang` + `dir` should be set together atomically on locale change. **I18N-RTL-02** (this file, CSS logical properties) — logical properties follow the direction that `dir` sets. **I18N-RTL-03** (this file, "Inline bidi isolation") — root `dir` sets the base direction; bidi isolation handles embedded foreign-direction inline fragments.

---

### I18N-RTL-02: Use CSS logical properties (`margin-inline-start`, `padding-inline-end`, etc.) instead of physical properties

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: CSS Logical Properties and Values Level 1 (W3C); MDN canonical reference
**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values — verbatim MDN canonical purpose: "The logical properties defined in this module enable defining properties relative to the content's writing direction, rather than a physical direction. This means content translated into languages with different writing modes will be rendered as intended."

**The rule**: CSS that sets directional properties (margin, padding, border, inset/positioning, text alignment, float) MUST use the **logical-property variants** (`margin-inline-start`, `padding-inline-end`, `border-inline-*`, `inset-inline-*`, `text-align: start` / `end`, `float: inline-start` / `inline-end`) — NEVER the physical-property variants (`margin-left`, `padding-right`, `border-left`, `left`/`right`, `text-align: left` / `right`, `float: left` / `right`). Logical properties auto-mirror under `dir="rtl"`: `margin-inline-start` applies to the LEFT side in LTR mode but the RIGHT side in RTL mode — without any `:dir(rtl)` selector duplication. Physical properties stay locked to their named side regardless of direction, producing wrong-side spacing under RTL: a button with `margin-left: 8px` keeps the 8px on the left in RTL mode, where it should be on the right (the "before-the-element-in-reading-order" side). **Two places stay physical, because their partner is:** `left: 50%` with `translateX(-50%)`, which centres a box (with `inset-inline-start: 50%` it stands beside the middle in RTL), and `left` or `right` set from `getBoundingClientRect()` or a pointer position.

**Code patterns to flag**:
- `margin-left` / `margin-right` / `padding-left` / `padding-right` / `border-left` / `border-right` — replace with `-inline-start` / `-inline-end` variants
- `text-align: left` / `text-align: right` — replace with `text-align: start` / `text-align: end`
- `float: left` / `float: right` — replace with `float: inline-start` / `float: inline-end`
- `left: 0` / `right: 0` (for positioned elements) — replace with `inset-inline-start: 0` / `inset-inline-end: 0`. Not `left: 50%` for centring, nor measured positions
- Tailwind utility classes `ml-*` / `mr-*` / `pl-*` / `pr-*` on a project supporting RTL — should be `ms-*` / `me-*` / `ps-*` / `pe-*` (Tailwind logical variants)
- styled-components / Emotion templates using physical `margin-left: ${theme.spacing.sm}` — same issue

**Correct pattern**:
```css
/* Logical properties auto-mirror under dir="rtl" */
.card {
  margin-inline-start: 1rem;    /* left in LTR; right in RTL */
  padding-inline: 1rem;         /* shorthand for inline-start + inline-end */
  border-inline-start: 2px solid var(--accent);
  text-align: start;            /* left in LTR; right in RTL */
}

.absolute-toolbar {
  position: absolute;
  inset-inline-end: 0;          /* right in LTR; left in RTL */
  inset-block-start: 0;         /* top in both (block-axis doesn't flip for horizontal writing) */
}
```
```html
<!-- Tailwind with logical variants -->
<div class="ms-4 pe-2 border-s-2 text-start">...</div>
```

**Quick-fix hint**: Replace physical directional CSS properties with their logical equivalents, except in the two places named in the rule. Audit `text-align: left` / `float: left` / inline-positioning `left` / `right` carefully — those are easy to miss. Logical margins are Baseline since January 2020, `padding-inline` and `inset-inline-*` since April 2021; `float: inline-start` works in Chrome since version 118 (October 2023).

**See also**: **I18N-RTL-01** (this file, `<html dir="rtl">`) — logical properties follow the direction that `dir` sets; the two together mirror the layout. **I18N-RTL-03** (this file, "Inline bidi isolation") — logical properties handle BLOCK-level direction; bidi isolation handles INLINE-level mixed-direction text (e.g., an English brand name embedded in Arabic prose).

---

### I18N-RTL-03: Inline bidi isolation for opposite-direction embedded text — use `<bdi>` or `dir="auto"` (never naïve concatenation)

**Severity**: MINOR, also in products without an RTL language, because users can type RTL names (MAJOR when the project declares an RTL-language target)
**Authority**: W3C i18n WG; Unicode Bidirectional Algorithm (UAX #9)
**Source**: https://www.w3.org/International/articles/inline-bidi-markup/ — verbatim W3C isolation guidance: "Not only does the attribute apply the correct base direction to the phrase, but when browsers encounter the `dir` attribute on an element they (directionally) **isolate** the text inside the element from the text surrounding it." Verbatim recommendation for runtime content: "If the phrase is tightly wrapped by an element already, you could just add `dir=\"auto\"` to that element. This directionally isolates the element's text and looks at the first strong character to determine what base direction to apply."

**The rule**: When user-facing text contains EMBEDDED FRAGMENTS in a DIFFERENT base direction than the surrounding text (e.g., an Arabic page mentioning an English brand name; an English page mentioning an Arabic phrase; a user-generated string of unknown direction interpolated into translated copy), the embedded fragment MUST be wrapped in an HTML element with directional isolation — either `<bdi>` (semantically "bidi isolate") OR an element with `dir="auto"` (any element; `dir="auto"` applies first-strong-character base direction + isolation). NEVER naïvely concatenate / interpolate opposite-direction fragments. Without isolation, the Unicode bidi algorithm (UAX #9) can move numbers and punctuation to the other side of the fragment: on an English page, an Arabic name followed by "3 reviews" is shown with the 3 before the name. `<bdi>` is Baseline since January 2020. NEVER use `<bdo>` (bidi override) for this — `<bdo>` forces a direction; `<bdi>` ISOLATES one. Override forces wrong rendering when the embedded text's direction is unknown.

**Code patterns to flag**:
- Direct interpolation of user-generated strings into translated copy: `t("greeting", { name: user.name })` where `name` could be Arabic / Hebrew text and the surrounding message is English (or vice versa) — needs `<bdi>` or `dir="auto"` wrapper at render time
- React JSX rendering user content inline: `<p>Hello, {user.name}!</p>` — wrap `user.name` in `<bdi>` to isolate
- Server-side string concatenation of user-generated bidi text into a wider message without isolation markup
- `<bdo>` used for user-generated content (forces wrong direction when source direction is unknown)
- Comments / posts / search results displaying multi-user content without per-item bidi isolation
- Phone numbers and dates in RTL prose without isolation: in an Arabic sentence `2026-05-14` is shown as `14-05-2026` and `+49 170 1234567` as `1234567 170 49+`

**Correct pattern**:
```jsx
// React: isolate user-generated content with <bdi>
<p>Hello, <bdi>{user.name}</bdi>! Welcome to <bdi>{brand.name}</bdi>.</p>
```
```jsx
// The same on an existing element, with dir="auto"
<p>Hello, <span dir="auto">{user.name}</span>!</p>
```
```jsx
// react-intl: pass an element as the value, not a string
<FormattedMessage id="greeting" defaultMessage="Hello, {name}!" values={{ name: <bdi>{user.name}</bdi> }} />
```
```jsx
// List of comments: isolate every author and every body
<ul>
  {comments.map((c) => (
    <li key={c.id}>
      <bdi>{c.authorName}</bdi>: <bdi>{c.body}</bdi>
    </li>
  ))}
</ul>
```

**Quick-fix hint**: For every user-generated content interpolated into prose, wrap in `<bdi>` (preferred — semantic) or `<span dir="auto">` (equivalent — any element with `dir="auto"`). For react-intl / FormatJS messages with embedded user values, pass JSX elements (not strings) so the bidi isolation wrapper renders correctly. Isolate phone numbers and dates in RTL prose too: digits are weak characters, so their parts can change places.

**See also**: I18N-RTL-01: the direction of the whole page. I18N-STR-05 (`i18n/strings.md`): a sentence is one message with placeholders; what goes into a placeholder can still need `<bdi>`.

---

### I18N-RTL-04: Directional icons mirror under RTL; non-directional icons do NOT mirror

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: Material Design (Bidirectionality); Apple Human Interface Guidelines (Right to left)
**Source**: https://m1.material.io/usability/bidirectionality.html — verbatim Material: "Do not mirror media playback buttons and the media progress indicator as they refer to the direction of the media being played, not the direction of time." + https://developer.apple.com/design/human-interface-guidelines/right-to-left — verbatim Apple: "Flip interface icons that represent text or reading direction." and "Don't flip logos or universal signs and marks." + https://developers.google.com/fonts/docs/material_icons — verbatim Google: "By default on the web, icons are not mirrored when the layout direction is mirrored."

**The rule**: Icons that express reading direction MUST mirror under RTL, with `transform: scaleX(-1)` or a separate asset. All other icons MUST NOT.
- **Mirror**: back and forward arrows, chevrons, previous and next in a list, icons that contain lines of text (list, document, chat), a speaker with sound waves, a person or vehicle that moves forward.
- **Do not mirror**: playback controls (play, rewind, fast-forward, track-skip) and the playback progress bar; clocks, refresh and history (clockwise is the same everywhere); the search magnifier and other objects held in the right hand; slashes, checkmarks, digits and logos.
- **Undo and redo** show a horizontal and a circular direction at once: either choice is fine.

**Code patterns to flag**:
- React/Vue components rendering directional icons (`<ChevronRight />`, `<ArrowLeft />`, `<BackIcon />`) without a `:dir(rtl)` style or a separate asset for RTL. Most icon libraries do not mirror on the web by themselves
- Icons with lines of text (list, document, chat) that stay in LTR form
- `text-align: left` + arrow icon on a button — the alignment + icon must BOTH respond to RTL
- Mirroring NON-directional icons via blanket `svg:dir(rtl) { transform: scaleX(-1) }` (breaks brand logos, search icons, etc.)
- `:dir(rtl) .icon` or `[dir="rtl"] .icon`: also mirrors icons inside a `dir="ltr"` region (I18N-RTL-10); write `.icon:dir(rtl)`
- Playback controls that mirror under RTL, track-skip included

**Correct pattern**:
```css
/* Only icons marked as directional mirror */
.icon-directional:dir(rtl) {
  transform: scaleX(-1);
}
```
```jsx
<button type="button" aria-label={t("nav.back")} onClick={goBack}>
  <ArrowLeft className="icon-directional" aria-hidden="true" />
</button>
```

**Quick-fix hint**: Audit every icon used in the UI and tag it as "directional" or "non-directional". Apply `transform: scaleX(-1)` ONLY to the directional set, with `.icon-directional:dir(rtl)`. `:dir()` is Baseline since December 2023; where older browsers matter, use `[dir="rtl"] .icon-directional` and undo it inside `dir="ltr"` regions.

**See also**: **I18N-RTL-01** (this file, `<html dir="rtl">`) — `:dir(rtl)` selectors fire when the document direction is set via dir attribute; without RTL-01's root-dir, no mirror occurs. **I18N-RTL-02** (this file, logical CSS properties) — logical properties auto-mirror layout; RTL-04 covers the parallel discipline for icon CONTENT mirroring. **VD-ICON-01..08** (`visual-design/iconography.md`) — icon-design rules (consistency, weight, semantic clarity) compose with RTL-04's mirror-decision discipline.

---

### I18N-RTL-05: Use HTML bidi markup (`<bdi>` / `dir`) — Unicode bidi control characters only where markup is impossible; reject them in identifiers

**Severity**: MAJOR where untrusted text is shown as a file name, link or account name (spoofing affects every product); otherwise MINOR
**Authority**: Unicode Standard Annex #9 Unicode Bidirectional Algorithm (UAX #9); W3C i18n WG guidance
**Source**: https://unicode.org/reports/tr9/ (the characters and the algorithm) + https://www.w3.org/International/questions/qa-bidi-unicode-controls (control characters are for text where markup is not available, such as the `title` element or attribute). Embeddings and overrides: U+202A (LRE), U+202B (RLE), U+202C (PDF, closes them), U+202D (LRO), U+202E (RLO). Isolates, since Unicode 6.3: U+2066 (LRI), U+2067 (RLI), U+2068 (FSI, direction from the first strong character), U+2069 (PDI, closes them).

**The rule**: Where markup is possible, use `<bdi>` or `dir` (I18N-RTL-03), not control characters inside the string. Control characters are right only where markup is not: `<title>`, attributes such as `title` and `aria-label`, notifications, plain-text mail, CSV. There, put the fragment between the isolates U+2068 and U+2069, not in the older embeddings or overrides, which also affect the text around them.

Text from users can contain these characters as well. In prose, keep them (removing them can damage correct text) and wrap the text in `<bdi>`, which stops their effect at its end. In file names, links, account names and other identifiers, reject them: U+202E (right-to-left override) can hide the real ending, so that `photo`, U+202E, `gpj.exe` is shown as `photoexe.jpg`.

**Code patterns to flag**:
- String wrapping like `"\u202B" + text + "\u202C"` in text that is rendered as HTML
- `text.replace(/[\u202A-\u202E\u2066-\u2069]/g, "")` on prose (damages correct bidi text)
- Untrusted file name stored or shown without a check for U+202A..U+202E and U+2066..U+2069; link, account name or other identifier without a check for all twelve bidi controls (`\p{Bidi_Control}`): `admin` with U+200E after it looks exactly like `admin`
- Audit log or terminal output that prints untrusted names with bidi controls unescaped

**Correct pattern**:
```jsx
// Markup is possible: isolate with an element
<p>Read more about <bdi>{userBrand}</bdi> on our blog.</p>
```
```js
// No markup possible (page title, aria-label, notification): isolate with FSI and PDI
const isolate = (text) => `\u2068${text}\u2069`;
document.title = t("profile.title", { name: isolate(user.name) });

// Links, account names and other identifiers: reject all twelve
const hasBidiControls = (name) => /\p{Bidi_Control}/u.test(name);
// File names: reject the nine that can hide the real ending. The marks U+200E, U+200F and U+061C can be there for a good reason
const canHideEnding = (fileName) => /[\u202A-\u202E\u2066-\u2069]/.test(fileName);

// Logs: show the characters as escapes, so that they do not reorder the line
const escapeBidi = (text) =>
  text.replace(/\p{Bidi_Control}/gu, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
```

**Quick-fix hint**: Replace control characters in rendered strings with `<bdi>` or `dir`. Reject every bidi control in links, account names and other identifiers, and U+202A..U+202E and U+2066..U+2069 in file names. Escape them in logs that people read.

**See also**: **I18N-RTL-03** (this file, inline bidi isolation) — when a fragment needs isolation. RTL-05 covers which means to use, and the control characters that arrive in untrusted text.

---

### I18N-RTL-06: Form-control alignment respects `dir` attribute — native controls auto-handle; custom controls need explicit logical alignment

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: HTML Living Standard (form-control directionality); CSS Logical Properties (for custom controls)
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/input — verbatim MDN documentation on `dirname` attribute: "Valid for `hidden`, `text`, `search`, `url`, `tel`, and `email` input types, the `dirname` attribute enables the submission of the directionality of the element. When included, the form control will submit with two name/value pairs: the first being the `name` and `value`, and the second being the value of the `dirname` attribute as the name, with a value of `ltr` or `rtl` as set by the browser."

**The rule**: Form controls (`<input>`, `<textarea>`, `<select>`) MUST respect the document's `dir` attribute: in RTL, text, placeholder and caret sit at the right side. Native HTML form controls do this AUTOMATICALLY when an ancestor (typically `<html>` per RTL-01) has `dir="rtl"`. Custom-styled form controls (replacing `<select>` with a div-based dropdown; replacing `<input>` with a contenteditable; using a custom date-picker / number-stepper / autocomplete) MUST EXPLICITLY apply logical-property alignment (`text-align: start` per I18N-RTL-02), and use the `dir` attribute correctly on the control container. Where users may type in either direction, such as a comment field, put `dir="auto"` on the field. Add `dirname="<field>-dir"` if the server should store the direction: it reports what the user typed only together with `dir="auto"`, otherwise just the direction of the page. **Exception:** URLs, email addresses, IBANs, codes and phone numbers run from left to right in every language. Give their text fields `dir="ltr"` (or `dir="auto"`); `type="tel"` has it already.

**Code patterns to flag**:
- Custom dropdown (`<div className="dropdown">`) styled with `text-align: left` regardless of direction
- Custom autocomplete / typeahead with hardcoded `padding-left: 8px` for the search icon (should be `padding-inline-start` per RTL-02)
- Date-picker UI rendering a calendar grid with hardcoded `direction: ltr` (should respect document dir; some pickers do flip)
- Number-stepper buttons (▲ ▼ ±) at hardcoded `right: 0` (should be `inset-inline-end: 0`)
- `<input>` field with `text-align: left` baked into stylesheet (should be `text-align: start`)
- Phone number, IBAN or URL in a plain text field without `dir`: `+49 170 1234567` is shown as `1234567 170 49+`
- `dirname` without `dir="auto"` (reports the direction of the page, not of the text the user typed)

**Correct pattern**:
```jsx
// The browser detects the direction of the typed text and submits it as "comment-dir"
<label>
  {t("comment.label")}
  <input type="text" name="comment" dir="auto" dirname="comment-dir" />
</label>
// comment=hello&comment-dir=ltr or comment=שלום&comment-dir=rtl
```
```jsx
// Field with an icon: the CSS below follows the direction of the page
<div className="search">
  <SearchIcon className="search-icon" aria-hidden="true" />
  <input className="search-input" type="search" aria-label={t("search.label")} />
</div>
```
```css
.search {
  position: relative;
}
.search-input {
  text-align: start;
  padding-inline: 36px 12px;    /* room for the icon at the start */
}
.search-icon {
  position: absolute;
  inset-inline-start: 8px;
  inset-block-start: 50%;
  transform: translateY(-50%);
}
```

**Quick-fix hint**: Audit every custom-styled form control for hardcoded `left` / `right` / `text-align: left` / `padding-left` — replace with logical-property equivalents per RTL-02. For fields in which users type their own text (comments, posts, messages), add `dir="auto"`. Native form controls usually need no changes beyond ensuring an ancestor has `dir="rtl"` per RTL-01.

**See also**: **I18N-RTL-01** (this file, `<html dir="rtl">`) — native form controls inherit direction from ancestor dir attribute; without RTL-01's root-dir, controls fall back to LTR. **I18N-RTL-02** (this file, CSS logical properties) — custom-styled form controls need logical properties to auto-mirror; physical-property styling locks the alignment regardless of document direction. **A11Y-009** (`accessibility/forms.md`) — composes with RTL-06: form-control accessible name + logical-property alignment together produce a usable RTL form.

---

### I18N-RTL-07: After a locale change, iframes and components that stored the direction are updated too

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: HTML Living Standard (the `dir` attribute)
**Source**: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir — direction inherits down the DOM tree (I18N-RTL-01), and from the host element into its shadow tree, whether the tree is open or closed. It does not reach the document inside an `<iframe>`, which has its own `<html dir>`, and it does not update a value that JavaScript has read and stored.

**The rule**: After a locale change, styles follow the new `<html dir>` by themselves, also inside shadow trees. Two things do not, and the code MUST update them: (a) components that need the direction in JavaScript (a carousel, a drawer animation, a component library's direction setting); (b) the documents inside iframes. Otherwise parts of the page keep the old direction until the next reload.

**Code patterns to flag**:
- React/Vue components that read `document.documentElement.dir` while rendering or once at startup (correct at first, stale after a locale change)
- Component library with its own direction setting (a provider or theme option) that does not receive the current direction
- Your own page in an `<iframe>` that is not told about the locale change; third-party embed without its language option (for example `hl` in a YouTube embed URL)
- `:host([dir="rtl"])` in a custom element: matches only when the host element itself carries `dir`; write `:host(:dir(rtl))`

**Correct pattern**:
```tsx
// The locale is the only source of the direction. The provider sets the attributes
// and hands the direction to components that need it in JavaScript.
import { createContext, useContext, useEffect, type ReactNode } from "react";
const DirectionContext = createContext<"ltr" | "rtl">("ltr");
export const useDirection = () => useContext(DirectionContext);

export function DirectionProvider({ locale, children }: { locale: string; children: ReactNode }) {
  const dir = getDir(locale); // see I18N-RTL-01
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);
  return <DirectionContext.Provider value={dir}>{children}</DirectionContext.Provider>;
}
```
```ts
// Your own iframes: tell each one, and name its origin instead of "*"
function announceLocale(locale: string) {
  document.querySelectorAll<HTMLIFrameElement>("iframe[data-locale-aware]").forEach((frame) => {
    frame.contentWindow?.postMessage({ type: "locale-change", locale }, new URL(frame.src).origin);
  });
}
```

**Quick-fix hint**: Derive the direction from the locale in one provider and pass it to the components that need it in JavaScript. Send your own iframes a `postMessage` on locale change; for third-party embeds, use the language option of the provider.

**See also**: **I18N-RTL-01** (this file, `<html dir="rtl">`) — where the direction is set. **I18N-STR-03** (`i18n/strings.md`, runtime `<html lang>` correctness) — `lang` needs the same update in iframes.

---

### I18N-RTL-08: Prefer HTML `dir` attribute over CSS `direction` property for typical RTL toggling

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: CSS Writing Modes Level 3 (W3C Recommendation)
**Source**: https://www.w3.org/TR/css-writing-modes-3/#direction — verbatim: "Because HTML UAs can turn off CSS styling, we recommend HTML authors to use the HTML dir attribute and <bdo> element to ensure correct bidirectional layout in the absence of a style sheet. Authors should not use direction in HTML documents."

**The rule**: In HTML, set the direction with the `dir` attribute, not with the CSS `direction` property. Both change the layout, but (1) direction belongs to the content and must survive when styles are missing, as in reader mode; (2) `:dir(rtl)` selectors react only to the attribute, so icons and animations that depend on them (I18N-RTL-04, I18N-RTL-09) stay in LTR form when only the CSS property is set.

**Code patterns to flag**:
- Global stylesheet rule `body { direction: rtl; }` or `html { direction: rtl; }` for RTL locales (should be `<html dir="rtl">`)
- Per-component CSS `.container.rtl { direction: rtl; }` toggled via JS class (should be `dir` attribute toggled instead)
- Theme system that swaps stylesheets to toggle direction (should toggle dir attribute alone — same CSS works for both directions when using logical properties per RTL-02)
- Both mechanisms in one codebase (`dir` in some places, CSS `direction` in others)

**Correct pattern**:
```html
<!-- HTML dir attribute on root (per RTL-01) -->
<html lang="ar" dir="rtl">
  <body>
    <!-- All descendants inherit direction; no CSS direction property needed -->
  </body>
</html>
```
```css
/* No direction property: logical properties and :dir() follow the attribute */
.callout {
  border-inline-start: 3px solid var(--accent);
}
.icon-directional:dir(rtl) {
  transform: scaleX(-1);  /* per I18N-RTL-04 */
}
```

**Quick-fix hint**: Search stylesheets for `direction: rtl` and `direction: ltr`. Replace each with the `dir` attribute on the element concerned: `<html>` for the page (I18N-RTL-01), the section root for a mixed-direction layout (I18N-RTL-10).

**See also**: **I18N-RTL-01** (this file, `<html dir="rtl">`) — where to set the attribute. **I18N-RTL-02** (this file, CSS logical properties) — the styles that follow it.

---

### I18N-RTL-09: RTL-aware animations + transforms — slide-in originates from logical-inline-start (`translateX` mirrors under RTL)

**Severity**: MAJOR when the project serves or plans a language written from right to left; otherwise no finding
**Authority**: CSS Transforms specification (W3C); CSSOM View (scroll positions)
**Source**: https://developer.mozilla.org/en-US/docs/Web/CSS/transform — `translateX(-100px)` always moves to the left, whatever the direction. https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollLeft — in RTL, `scrollLeft` is 0 at the start of the content (the right end) and negative towards the end.

**The rule**: Elements that move horizontally from or to an edge (side panels, drawers, carousels, toasts from the side) MUST mirror their motion under RTL: a panel that comes in from the left in LTR comes in from the right in RTL. `translateX` has no logical form, so set the distance in a custom property and change its sign with `:dir(rtl)`. Scroll positions have the same problem: 0 is the start in both directions, but in RTL every position after it is negative, so `scrollBy({ left: 300 })` at the start does nothing.

**Code patterns to flag**:
- `@keyframes slideIn { from { transform: translateX(-100%); } to { transform: translateX(0); } }` (always physically left-side; wrong under RTL)
- `element.style.transform = "translateX(-200px)"` programmatic transforms with physical direction (should mirror under RTL)
- Positive scroll values for "next", such as `scrollBy({ left: 300 })` or `scrollLeft = index * width`, without a sign change for RTL. `scrollLeft = 0` for "start" is right in both directions
- React-spring / Framer Motion / GSAP animations with hardcoded `x: -100` / `x: 100` values
- Carousel transitions assuming "next slide enters from the right" (in RTL, "next" should enter from the LEFT visually because the reading order is right-to-left)
- Drawer/sidebar that hardcodes `left: 0` with `transform: translateX(-100%)`
- `@keyframes` inside a `:dir(rtl)` rule (browsers ignore it)

**Correct pattern**:
```css
/* The custom property carries the direction; transitions and keyframes both use it */
.drawer {
  --hidden-at: -100%;
  position: fixed;
  inset-inline-start: 0;
  transform: translateX(var(--hidden-at));
  visibility: hidden;  /* keeps the closed drawer out of the tab order */
  transition: transform 250ms ease, visibility 250ms;
}
.drawer:dir(rtl) {
  --hidden-at: 100%;
}
.drawer.open {
  transform: none;
  visibility: visible;
}
.toast {
  --from: -100%;
  animation: slide-in 250ms ease;
}
.toast:dir(rtl) {
  --from: 100%;
}
@keyframes slide-in {
  from { transform: translateX(var(--from)); }
}
@media (prefers-reduced-motion: reduce) {
  .drawer { transition: none; }
  .toast { animation: none; }
}
```
```ts
// Carousel: "next" is a negative distance in RTL
function scrollToNext(container: HTMLElement) {
  const sign = getComputedStyle(container).direction === "rtl" ? -1 : 1;
  container.scrollBy({ left: sign * container.clientWidth });
}
```

**Quick-fix hint**: Search for `translateX`, `x:` in animation libraries, `scrollLeft`, `scrollTo` and `scrollBy`. In CSS, move the distance into a custom property and change its sign with `:dir(rtl)`. In JavaScript, take the sign from `getComputedStyle(element).direction`, or use `scrollIntoView({ inline: "start", block: "nearest" })`, which follows the direction by itself.

**See also**: **I18N-RTL-02** (this file, CSS logical properties) — static layout; `transform` has no logical form. **I18N-RTL-04** (this file, mirrored icons) — icons mirror with `transform: scaleX(-1)`, motion with the sign of `translateX`.

---

### I18N-RTL-10: Mixed-direction layouts — global nav LTR + RTL content (or vice versa) via per-region `dir` attribute + bidi isolation

**Severity**: MINOR when the project serves or plans a language written from right to left (MAJOR when the mixed-direction surface is a primary UX flow rather than a metadata footer); otherwise no finding
**Authority**: W3C i18n WG guidance on mixed-direction content
**Source**: https://www.w3.org/International/articles/inline-bidi-markup/ + https://www.w3.org/International/articles/inline-bidi-markup/uba-basics — W3C i18n WG guidance: "In HTML the base direction is either set explicitly by the nearest parent element that uses the `dir` attribute, or, in the absence of any such attribute, is inherited from the default direction of the document, which is left-to-right." W3C uba-basics mixed-direction handling (paraphrased — see source for canonical wording): additional markup, metadata, or special approaches are needed to establish the correct base direction for a range of text, and in certain instances it is necessary to isolate adjacent ranges of text in order to produce the desired ordering.

**The rule**: When a page mixes opposite-direction regions (common cases: an admin dashboard's nav/sidebar is LTR English while content body is RTL Arabic; a documentation site's chrome stays LTR while embedded code samples + technical-prose body switches per locale; a multi-tenant SaaS app's owner-chrome is the operator's language while customer-content is per-tenant locale), per-region `dir` attribute MUST be set on the section root — NOT relying solely on the document root direction. Each mixed-direction region acts as a bidi-isolation boundary: setting `dir="ltr"` on a `<nav>` inside a `dir="rtl"` document keeps the nav rendering left-to-right with text aligned left, while the surrounding body inherits the document root's RTL direction. This composes with `<bdi>` for inline bidi isolation (per RTL-03): root document direction + per-region dir overrides + inline bidi isolation together cover the full mixed-direction surface.

**Code patterns to flag**:
- Admin dashboard with English nav + Arabic content body where the nav inherits `dir="rtl"` (should carry `dir="ltr"`, and `lang="en"` per A11Y-003)
- Documentation site with code samples that inherit RTL when document is RTL (code samples must stay LTR — code is a different "language" with explicit LTR semantics)
- `dir` on an `<iframe>` element to change the document inside it (has no effect there; that document needs its own `dir`, see I18N-RTL-07)
- Multi-tenant app where the host operator's chrome should stay one direction while tenant content varies (must use per-tenant-region dir attribute)
- CSS `direction: ltr` on a section inside an RTL document (works but is the wrong mechanism per RTL-08; should be HTML dir attribute)

**Correct pattern**:
```html
<!-- Document root: RTL for Arabic locale -->
<html lang="ar" dir="rtl">
<body>
  <!-- Global nav: explicitly LTR (operator's UI is LTR English) -->
  <nav dir="ltr" lang="en" aria-label="Admin">
    <a href="/dashboard">Dashboard</a>
    <a href="/settings">Settings</a>
  </nav>

  <!-- Main content: inherits document-root RTL -->
  <main>
    <h1>مرحبا بك في لوحة التحكم</h1>
    <p>هذا هو المحتوى الرئيسي.</p>

    <!-- Code samples explicitly LTR (code is a different "language") -->
    <pre dir="ltr"><code class="language-typescript">
const greet = (name) =&gt; `Hello, ${name}!`;
    </code></pre>

    <!-- User-generated content with unknown direction: bidi isolation per RTL-03 -->
    <blockquote><bdi>{user.comment}</bdi></blockquote>
  </main>

  <!-- Footer: operator metadata in LTR English -->
  <footer dir="ltr" lang="en">© 2026 Acme Corp</footer>
</body>
</html>
```

**Quick-fix hint**: For mixed-direction layouts, identify which sections carry which directionality + set explicit `dir` on each section root. Code samples are always LTR; the operator's interface keeps the direction of the operator's language.

**See also**: **I18N-RTL-01** (this file, `<html dir="rtl">`) — RTL-01 establishes the document-root direction; RTL-10 extends to per-region overrides for mixed-direction layouts. **I18N-RTL-03** (this file, inline bidi isolation) — RTL-10 covers BLOCK-level mixed direction (sections); RTL-03 covers INLINE-level mixed direction (embedded fragments). Together they cover the full mixed-direction surface: section-level dir + inline `<bdi>` isolation.
