# Dark Patterns — Accessibility-as-trap (DP-A11Y-01..06)

Part of [.aivv/standards/dark-patterns/](README.md).

### DP-A11Y-01: Accessibility-overlay widgets claiming WCAG compliance

**Severity**: MAJOR
**Rationale**: Third-party "accessibility overlay" widgets (AccessiBe, UserWay, EqualWeb, etc.) that claim to make sites WCAG-compliant but actually fail to fix structural issues — and often break native assistive-tech behavior. Documented widely by the accessibility community.
**Source**: Overlay Fact Sheet — https://overlayfactsheet.com/; FTC order against accessiBe (unproven claims that its plug-in makes any website WCAG-compliant) — https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million

**The rule**: accessibility overlays are not substitutes for native accessibility work; their "WCAG compliant" claims are not endorsed by the assistive-tech community.

**Code patterns to flag**:
- A script from `acsbapp.com` (accessiBe), `cdn.userway.org`, `cdn.equalweb.com`, `audioeye.com` or `audioeye-services.com`
- Banner: "Compliant with WCAG 2.1 AA" tied to an overlay-widget script

**Correct pattern**: native accessibility implementation per `accessibility/` rules; no overlay substitute.

**Quick-fix hint**: search for these hosts, also in the tag manager and in plugins of the shop or CMS.

---

### DP-A11Y-02: "Skip to content" link visually hidden permanently (see A11Y-005)

Same rule as [A11Y-005](../accessibility/semantic-structure.md); use and cite that one.

---

### DP-A11Y-03: ARIA-roles used to suppress accessibility warnings

**Severity**: MAJOR
**Rationale**: Adding `role="..."` not to improve semantics but to silence automated-accessibility-checker warnings.
**Source**: W3C, "No ARIA is better than Bad ARIA" — https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/

**The rule**: `role` attributes reflect actual semantic purpose; "we added role X to silence the warning" is the anti-pattern.

**Code patterns to flag**:
- `<div role="main">` on several containers that are visible at the same time (only one visible main area is allowed)
- Role that hides what the element is, such as `role="presentation"` on a table with data. Judge a role by what it does, not by a comment next to it ("to satisfy axe")

**Correct pattern**: use native elements (`<main>`, `<nav>`, `<button>`) over ARIA roles; ARIA only when no native equivalent.

**Quick-fix hint**: grep for `role=` attributes; review for "silence the linter" intent.

---

### DP-A11Y-04: Color-contrast falsely claimed via theme metadata

**Severity**: MAJOR
**Rationale**: Components or design tokens labeled "WCAG-AA-contrast" or `wcagAACompliant: true` without runtime contrast verification.
**Source**: WCAG — https://www.w3.org/WAI/standards-guidelines/wcag/

**The rule**: a claim about contrast rests on a measurement of the colors as they are shown. A label on a design token is not enough.

**Code patterns to flag**:
- Label such as `wcag_aa: true` on a color that misses 4.5:1 for text on the background it is used on. Calculate the contrast; a label that is right is no finding

**Correct pattern**: a test that calculates the contrast of each pair of colors.

**Quick-fix hint**: theme / design-token files: calculate the pairs that the label speaks of.

---

### DP-A11Y-05: Auto-translate / TTS as accessibility substitute

**Severity**: MINOR
**Rationale**: Auto-translation widgets or text-to-speech overlays presented as "accessibility features" when they don't address the actual barrier (a deaf user doesn't need TTS).
**Source**: Overlay Fact Sheet — https://overlayfactsheet.com/

**The rule**: accessibility features address specific barriers; TTS / auto-translate are useful additions but don't substitute for proper a11y implementation.

**Code patterns to flag**:
- "Accessibility" menu offering only TTS / translate / font-resize as "compliance"
- Marketing copy framing TTS as WCAG compliance

**Correct pattern**: TTS / translation as additive features; not labeled as compliance substitutes.

**Quick-fix hint**: accessibility-menu component — review feature framing.

---

### DP-A11Y-06: "Disability assistance" gated behind extra steps

**Severity**: MAJOR
**Rationale**: A "Need accessibility help?" path that requires phone-only / chat-only contact for disabled users while abled users use self-service.
**Source**: WCAG — https://www.w3.org/WAI/standards-guidelines/wcag/

**The rule**: support channels are accessible to all users equally; "disability assistance" doesn't gate self-service.

**Code patterns to flag**:
- Phone is the only channel for accessibility help while others get self-service
- Account-recovery flow routing screen-reader users to phone

**Correct pattern**: equal-access support paths.

**Quick-fix hint**: support / help pages — verify channel-symmetric access.
