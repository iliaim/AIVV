# Dark Patterns — Consent + privacy (DP-CONSENT-01..12)

Part of [.aivv/standards/dark-patterns/](README.md).

### DP-CONSENT-01: Pre-checked opt-in for non-essential cookies

**Severity**: MAJOR
**Rationale**: A box that is ticked in advance is not consent under the GDPR (Recital 32: "Silence, pre-ticked boxes or inactivity should not therefore constitute consent."), and people who do not notice it share data they did not mean to share.
**Source**: GDPR Recital 32 — https://gdpr-info.eu/recitals/no-32/; Directive 2002/58/EC, Article 5(3) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32002L0058

**The rule**: cookie banners pre-check ONLY strictly-necessary cookies; analytics / advertising / social-media categories start unchecked. Where the law covers it, use and cite DP-LEGAL-06.

**Code patterns to flag**:
- `<Checkbox checked={true}>` for `marketing` / `analytics` / `social` categories on first render
- Default consent object: `{necessary: true, analytics: true, marketing: true}` — last two should be false

**Correct pattern**: `{necessary: true, analytics: false, marketing: false, social: false}` initially; user must check to enable.

**Quick-fix hint**: cookie-consent initial state — verify only necessary is true.

---

### DP-CONSENT-02: Asymmetric Accept/Reject buttons

**Severity**: MAJOR when the refusal is hard to see or to recognise as a choice; MINOR when it is only less prominent
**Rationale**: A refusal that users do not see or recognise can make the consent invalid. EU authorities judge this case by case and set no general standard for colours or contrast.
**Source**: EDPB Cookie Banner Taskforce report, paragraphs 14, 17 and 18 — https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf

**The rule**: "Reject all" is as easy to see and to read as "Accept all". In the EU, identical styling is good practice, not law. California wants both choices equally prominent (COMP-LEGAL-03). A refusal that is missing from the first layer is DP-CONSENT-04. Where the law covers it, use and cite DP-LEGAL-06.

**Code patterns to flag**:
- "Refuse" as a link inside a paragraph of the banner, or outside the banner, with nothing that draws attention to it
- Reject button whose text hardly differs from its background
- `<Button variant="primary">Accept all</Button>` next to a plain but legible `<a>Reject</a>` (MINOR)

**Correct pattern**: "Accept all" and "Reject all" as two buttons of the same kind, next to each other.

**Quick-fix hint**: cookie-banner buttons — verify same component / variant for both.

---

### DP-CONSENT-03: "Necessary" cookie misclassification

**Severity**: MAJOR
**Rationale**: Marking advertising cookies as "necessary" to bypass consent requirements is a documented dark pattern caught by EU regulators in enforcement actions.
**Source**: Directive 2002/58/EC, Article 5(3) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32002L0058; audience statistics: CNIL (France) — https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience, UK PEC Regulations, Schedule A1, paragraphs 5 and 6 — https://www.legislation.gov.uk/ukpga/2025/18/schedule/12; preferences: EDPB Cookie Banner Taskforce report, paragraph 30 — https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf

**The rule**: "Necessary" / "Strictly necessary" holds ONLY what the site cannot do without: session, sign-in, security, load balancing, basket, and the answer to the cookie question itself. A preference that the user set, such as the language or a dark theme, needs no consent either; the UK asks for a notice and a way to object. Marketing pixels never qualify. Analytics usually needs consent. France and the UK exempt statistics that serve only to improve the site itself, under conditions; the UK here, too, requires a notice and a simple way to object. Where the law covers it, use and cite DP-LEGAL-06.

**Code patterns to flag**:
- Cookie-category config with `necessary: ['_ga', 'fbp', 'fbc', ...]`

**Correct pattern**: necessary = session, sign-in, security, load balancing, basket, the user's own settings and the answer to the banner; everything else waits for consent.

**Quick-fix hint**: cookie-category mapping — audit which categories include tracking IDs.

---

### DP-CONSENT-04: Hidden "Reject" in "Manage preferences"

**Severity**: MAJOR
**Rationale**: Banner shows only "Accept all" + "Manage preferences" — no top-level "Reject all" — forcing users to click through, toggle each category off, and click Save. Cookie-consent dark pattern.
**Source**: EDPB Cookie Banner Taskforce report, paragraph 8 (most authorities see an infringement in a consent layer without a way to refuse) — https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf

**The rule**: "Reject all" / "Decline" available at the first banner level, not behind a multi-click preferences flow. Where the law covers it, use and cite DP-LEGAL-06.

**Code patterns to flag**:
- `<CookieBanner>` with only "Accept" + "Manage" buttons
- "Reject all" requiring users to first open the preferences modal

**Correct pattern**: three buttons at first level: Accept / Reject / Customize.

**Quick-fix hint**: cookie-banner first-render buttons — verify that "Reject" is there wherever "Accept" is.

---

### DP-CONSENT-05: Re-prompting after rejection

**Severity**: MAJOR
**Rationale**: Re-showing the consent banner on every page load after the user already rejected — wearing them down — violates GDPR's "freely given" consent principle.
**Source**: GDPR Article 7 — https://gdpr-info.eu/art-7-gdpr/; CNIL cookie FAQ (keeping the choice for 6 months is good practice) — https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/FAQ

**The rule**: rejection is remembered for at least 6 months (good practice; the GDPR sets no period); earlier re-prompting only on substantive policy changes.

**Code patterns to flag**:
- Banner shown while the stored value is not "accepted" (`status !== 'accepted'`), so it comes back after every refusal
- Reject button that stores nothing
- Consent-banner displays whenever any non-necessary category is missing, without distinguishing "never decided" from "rejected"

**Correct pattern**: store `{status: 'rejected', expiresAt: now + 6mo}`; re-prompt only after expiry or policy change.

**Quick-fix hint**: consent-storage logic — verify rejection persists.

---

### DP-CONSENT-06: Confirmshaming in privacy choices

**Severity**: MAJOR
**Rationale**: "No thanks, I don't want to receive helpful updates" — using guilt-laden copy on opt-out buttons. Confirmshaming dark pattern.
**Source**: deceptive.design "Confirmshaming" — https://www.deceptive.design/types

**The rule**: opt-out copy is neutral ("Decline", "No thanks"), never guilt-laden. "Not now" or "Ask me later" stands only next to a real "No": alone it means that the question comes back.

**Code patterns to flag**:
- `<Button>No, I don't want to save money</Button>`
- `<Button>Skip — I prefer the harder way</Button>`

**Correct pattern**: "No thanks", "Decline" — neutral framing.

**Quick-fix hint**: grep opt-out button labels for emotional/judgmental adjectives.

---

### DP-CONSENT-07: Privacy-policy link absent from consent surface

**Severity**: MAJOR
**Rationale**: Consent must be informed: people need to know who uses their data and why, and where to read more, before they decide.
**Source**: GDPR Articles 4(11) and 13 — https://gdpr-info.eu/art-4-gdpr/, https://gdpr-info.eu/art-13-gdpr/

**The rule**: every consent request says who uses the data and why, and links to the full notice. Where the law covers it, use and cite COMP-LEGAL-01 when that information is missing, and DP-LEGAL-08 when it is there but hidden.

**Code patterns to flag**:
- `<CookieBanner>` with copy + buttons only; no privacy-policy `<a>`
- Banner that names no purpose ("We use cookies to improve your experience")

**Correct pattern**: one sentence that names the purposes, a link to the notice, then the buttons.

**Quick-fix hint**: cookie-banner first-render — verify privacy-policy link presence.

---

### DP-CONSENT-08: Tracking before consent

**Severity**: MAJOR
**Rationale**: Storing or reading tracking data on the device of a user in the EU or the UK needs consent first (ePrivacy Directive, Article 5(3), and its national laws).
**Source**: Directive 2002/58/EC, Article 5(3) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32002L0058

**The rule**: for users in the EU and the UK, tracking scripts load only after `consent.analytics === true` (or equivalent category). DP-CONSENT-03 names the exempt statistics. Where the law covers it, use and cite DP-LEGAL-06.

**Code patterns to flag**:
- `<script src="https://www.googletagmanager.com/gtm.js"></script>` in `<head>` unconditional
- `gtag('config', ...)` called on app mount before consent state is loaded

**Correct pattern**: consent-conditional script injection (`if (consent.analytics) inject(gtm)`), or Google Consent Mode in its basic form. The advanced form loads the tags and sends pings before consent (https://developers.google.com/tag-platform/security/concepts/consent-mode).

**Quick-fix hint**: third-party tracking scripts — verify each is consent-gated.

---

### DP-CONSENT-09: Withdrawal harder than giving consent

**Severity**: MAJOR
**Rationale**: People who agreed once find no way back to the choices.
**Source**: EDPB Cookie Banner Taskforce report, paragraph 32 — https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf

**The rule**: a site with a consent banner has a link or icon on every page that opens the choices again, typically in the footer. The extra click is fine. Where the law covers it, use and cite DP-LEGAL-09.

**Code patterns to flag**:
- No link or icon to the consent choices
- Withdrawal requires email to support@

**Correct pattern**: `<Footer><Link to="/privacy-settings">Privacy preferences</Link></Footer>` reachable everywhere.

**Quick-fix hint**: site-wide footer — verify privacy-settings link.

---

### DP-CONSENT-10: Bundled consent (forced action)

**Severity**: MAJOR
**Rationale**: Consent that bundles unrelated purposes ("Sign up to agree to terms AND receive marketing emails AND share data with partners") — user cannot accept terms without accepting the others.
**Source**: GDPR Article 7 — https://gdpr-info.eu/art-7-gdpr/

**The rule**: each purpose has its own consent toggle; only legally-required consents are bundled with primary action. Where the law covers it, use and cite DP-LEGAL-05.

**Code patterns to flag**:
- `<Checkbox required>I agree to terms AND marketing AND data-sharing</Checkbox>`
- Signup flow with single "I agree" covering 3+ unrelated purposes

**Correct pattern**: terms = mandatory bundled with signup; marketing / data-sharing = separate optional checkboxes.

**Quick-fix hint**: signup terms checkbox — verify scope is terms only.

---

### DP-CONSENT-11: Personalization gated behind consent without alternative

**Severity**: MINOR
**Rationale**: "Accept cookies to personalize your experience" framing implies consent is the only path to a good experience — coercion vs free choice.
**Source**: GDPR Article 7 — https://gdpr-info.eu/art-7-gdpr/

**The rule**: site functionality must work for users who reject non-essential consent; copy avoids "Accept to enjoy the full experience" framing.

**Code patterns to flag**:
- Cookie-banner copy: "Accept all cookies for the best experience"
- Site features locked behind analytics-consent state

**Correct pattern**: site works in baseline form without non-essential consent; consent-gated features clearly labeled.

**Quick-fix hint**: cookie-banner copy + post-reject site behavior — verify usability preserved.

---

### DP-CONSENT-12: Dark-patterned data-portability request flows

**Severity**: MAJOR
**Rationale**: GDPR Article 20 requires data portability; some sites bury the export request behind multi-day delays, identity-verification beyond what's necessary, or PDF-only exports that defeat portability.
**Source**: GDPR Articles 12(3), 12(6) and 20 — https://gdpr-info.eu/art-12-gdpr/, https://gdpr-info.eu/art-20-gdpr/

**The rule**: a request for one's own data is easy to find and to send, and the answer comes in a machine-readable format (JSON / CSV) within one month, or up to three for complex requests. Where the law covers it, use and cite COMP-LEGAL-08.

**Code patterns to flag**:
- Export that asks a logged-in user for identity documents without a reason to doubt who they are
- Export route returning PDF-only when user requested raw data

**Correct pattern**: in-app export flow with JSON/CSV download; clear ETA.

**Quick-fix hint**: account-data-export feature — verify in-app + machine-readable.
