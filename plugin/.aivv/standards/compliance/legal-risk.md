# Compliance — Legal risk

Part of [.aivv/standards/compliance/](README.md) (COMP-LEGAL-NN). Each rule covers a duty set by a statute or regulation, and cites that law or the regulator's own guidance. These findings count as law (L1, defined in `skills/aivv-fix/references/polish-and-l1-source-policy.md`), so they are shown whatever the severity threshold.

Each rule says who the law covers. Where that depends on something a code review cannot see, such as company size, number of customers, kind of business or legal basis, ask before raising the finding.

**⚠️ NOT LEGAL ADVICE.** AIVV is a code-review tool, not a legal advisor. Findings under COMP-LEGAL-* identify code patterns that *correlate with* documented enforcement actions, regulator guidance, or statutory text. They are NOT a substitute for review by qualified counsel in your jurisdiction. Statutes evolve; enforcement priorities shift; jurisdiction-specific interpretation matters. Treat AIVV findings as a screening layer that points at "this pattern has been the subject of [regulator] actions / [statute] §[N]" — then consult counsel before acting on the finding's "fix" suggestion in a production legal-sensitive context.

**Severity convention:** COMP-LEGAL-* findings are forced-shown regardless of `severity_threshold`. Apply the CRITICAL/DISPOSITION floor when declared Project Context makes the cited authority applicable, or when applicability is undeclared and the code pattern plausibly falls inside that authority. If declared context makes the authority inapplicable, render the L1 citation as a context note / POLISH or lower-priority DISPOSITION rather than borrowing the hard-statute floor. Legal-risk findings carry high reviewer urgency because the cost of a false-negative can be regulator action / lawsuit / platform delisting — not user inconvenience.

**Scope-relationship to `dark-patterns/legal.md`:** The DP-LEGAL-* subset (DP-LEGAL-01..13) covers manipulative-UX patterns that ALSO trigger legal risk (forced-continuity subscriptions, hidden recurring fees, fake scarcity disclosures, etc.) — those rules are anchored on the *behavioral-manipulation* axis with legal authority as supporting weight. COMP-LEGAL-* in this file covers the **transparency / disclosure / data-subject-rights / accessibility-lawsuit** legal-risk axis directly, where the rule's primary anchor IS the statute (GDPR, CCPA, FTC, COPPA, ADA, Section 508, EAA) and dark-pattern UX is incidental.

---

### COMP-LEGAL-01: GDPR Article 13 — disclose required information at point of data collection

**Severity**: CRITICAL
**Authority**: EU GDPR Regulation (EU) 2016/679, Article 13
**Source**: https://gdpr-info.eu/art-13-gdpr/ — verbatim Article 13(1)(a): "the identity and the contact details of the controller and, where applicable, of the controller's representative". Verbatim Article 13(1)(c): "the purposes of the processing for which the personal data are intended as well as the legal basis for the processing".

**Who it covers**: anyone who processes personal data and is established in the EU, or offers goods or services to people in the EU or monitors their behaviour there (GDPR Article 3). The UK GDPR has the same rule for the UK. Purely personal or household use is exempt.

**The rule**: When you collect personal data from the person it concerns (signup, contact, newsletter or comment forms), tell them at that moment: (1) who the controller is and how to contact it, and its EU representative if it has one; (2) how to contact the data protection officer, if there is one; (3) the purposes and the legal basis, and the legitimate interests if that is the basis; (4) who receives the data; (5) transfers outside the EU and their safeguards; (6) how long the data is kept, or how that is decided; (7) the rights to access, correction, erasure, restriction, objection, portability, withdrawal of consent and complaint to a supervisory authority; (8) whether the person must provide the data and what happens if they do not; (9) automated decisions under Article 22, with their logic and consequences. A clearly visible link to the privacy notice on every page is accepted; a link or notice on the page with the form is best practice (WP260 rev.01, https://ec.europa.eu/newsroom/article29/items/622227).

**Code patterns to flag**:
- Page that collects personal data with no visible link to a privacy notice, neither beside the form nor elsewhere on the page
- Form submitting to `/api/signup` with retention period nowhere disclosed (Article 13(2)(a))
- Newsletter subscribe component imported from a marketing-platform vendor (Mailchimp, ConvertKit, HubSpot) without confirming the vendor-rendered disclosure surfaces the required Article 13 items
- Marketing that relies on consent with no separate, unticked opt-in (Article 7)

**Correct pattern**:
```jsx
<form onSubmit={handleSignup}>
  <fieldset>
    <legend>Create account</legend>
    <label>Email <input type="email" name="email" autoComplete="email" required /></label>
    <label>Name <input type="text" name="name" autoComplete="name" required /></label>

    <details>
      <summary>How we use your data</summary>
      <p>We are Acme Corp, privacy@acme.example (EU representative: Acme EU Ltd; data protection officer: dpo@acme.example).
         We need your email and name to run your account (contract, Art. 6(1)(b)); without them we cannot open one.
         Our hosting and email providers receive them. We delete them when you close the account, except records the law
         makes us keep. You can ask for access, correction, erasure, restriction or a copy of your data, object to its use,
         and complain to your supervisory authority. <a href="/privacy">Full privacy notice</a></p>
    </details>

    <label>
      <input type="checkbox" name="marketing_consent" />
      Also send me product updates (optional; you can withdraw at any time)
    </label>

    <button type="submit">Create account</button>
  </fieldset>
</form>
```

**Quick-fix hint**: Put a clearly visible privacy-notice link on every page. Beside each form that collects personal data, add the link or a short notice: who you are, what you collect, why, on what legal basis, for how long, who receives it, and what rights the person has.

**Consult counsel**: this rule finds missing notices in code. Determining the *correct content* of the Article 13 notice (purpose statement, legal basis, retention period, recipient categories) requires legal review of your specific data flows and downstream third-parties. AIVV cannot tell you what your retention period should be or whether your legal basis is "consent" vs "legitimate interest" — those are jurisdiction- + counsel-specific.

**See also**: **DP-LEGAL-08** (`dark-patterns/legal.md`, "GDPR Article 13 — Transparency at Collection") — covers a notice that is present but hidden or misleading; COMP-LEGAL-01 covers one that is missing or incomplete. **DP-LEGAL-05** (`dark-patterns/legal.md`, "GDPR Article 7 — Active Consent") — covers how consent is asked for when consent is the legal basis.

---

### COMP-LEGAL-02: GDPR Article 17 — provide a working "right to erasure" mechanism

**Severity**: CRITICAL
**Authority**: EU GDPR Regulation (EU) 2016/679, Article 17 ("Right to erasure / right to be forgotten")
**Source**: https://gdpr-info.eu/art-17-gdpr/

**Who it covers**: anyone who processes personal data and is established in the EU, or offers goods or services to people in the EU or monitors their behaviour there (GDPR Article 3). The UK GDPR has the same rule for the UK. Purely personal or household use is exempt.

**The rule**: A person can ask for their personal data to be erased, and the controller must do so without undue delay when one of six grounds applies (data no longer needed, consent withdrawn, objection upheld, unlawful processing, a legal duty to erase, data collected from a child for an online service). Article 17(3) limits the right (legal obligations, legal claims, freedom of expression). The controller must answer within one month, extendable by two (Article 12(3)), and offer a way to ask electronically (Recital 59). An in-app "Delete my account" flow, a working email address or a web form all qualify; the GDPR does not require self-service.

**Code patterns to flag**:
- No way at all to ask for erasure: no function in the app, and no email address or form named for it
- "Delete account" button that only disables the account (preserves data) without an actual erasure path
- Erasure that can be requested only by post, fax or phone
- Soft-delete with no documented hard-delete schedule (data retained indefinitely in the deleted-account state defeats Article 17 unless legal-retention obligations explicitly apply)
- Account-deletion that wipes the account UI surface but leaves user records in analytics platforms / email service providers / data warehouses without a documented downstream-deletion pipeline

**Correct pattern**:
```jsx
function AccountSettingsPage() {
  return (
    <main>
      <h1>Account settings</h1>
      {/* … other settings … */}

      <section aria-labelledby="data-rights">
        <h2 id="data-rights">Your data rights</h2>
        <ul>
          <li><a href="/account/data-export">Export my data (GDPR Art. 20)</a></li>
          <li><a href="/account/correction">Correct my data (GDPR Art. 16)</a></li>
          <li><a href="/account/erasure">Delete my account and erase my data (GDPR Art. 17)</a></li>
        </ul>
      </section>
    </main>
  );
}

// Erasure flow
async function eraseAccount(userId: string, requestedAt: Date) {
  // 1. Confirm with user (per COMP-WCAG-AAA-12 + A11Y-064)
  // 2. Soft-delete with documented 30-day grace period for cancellation
  // 3. Hard-delete after grace period — propagate to:
  //    - primary DB (transactional erasure)
  //    - analytics platforms (Segment forget API / Mixpanel delete API / Amplitude DSR endpoint)
  //    - email service provider (Mailchimp delete API / SendGrid suppression list)
  //    - data warehouse + backups (per documented retention schedule)
  //    - third-party processors per DPA (Data Processing Agreement)
  // 4. Audit log retained per legal-records retention; data-subject record purged
}
```

**Quick-fix hint**: Give people a way to ask for erasure; a "Delete account" flow in account settings is the simplest. Document the deletion pipeline: which downstream systems also delete (analytics, email, warehouse), what's retained for legal/audit reasons, and what the timeline is. Test the end-to-end flow against a test account before shipping.

**Consult counsel**: legal-retention obligations vary by jurisdiction and industry (tax, finance, healthcare, anti-money-laundering). Determine what MUST be retained vs. what CAN be erased with counsel; encode the retention exemptions in code rather than discovering them post-hoc.

**See also**: **DP-LEGAL-01** (`dark-patterns/legal.md`, "US easy-cancellation obligation") + **DP-LEGAL-02** (same file, "FTC Channel-Asymmetric Cancellation") — those rules are about stopping charges, this one about erasing data. Cite ROSCA or state law for the first and Article 17 for the second; cite both only when one flow does both. **DP-LEGAL-09** (`dark-patterns/legal.md`, "GDPR Article 7(3) — Withdrawal as Easy as Consent") — withdrawing consent stops future processing; erasure deletes past data. **COMP-LEGAL-03** (this file, "CCPA / CPRA — provide a 'Do Not Sell or Share My Personal Information' link") — a business covered by both laws needs both mechanisms.

---

### COMP-LEGAL-03: CCPA / CPRA — provide a "Do Not Sell or Share My Personal Information" link

**Severity**: CRITICAL
**Authority**: California Consumer Privacy Act (CCPA, Civil Code §1798.100 et seq.) as amended by California Privacy Rights Act (CPRA)
**Source**: https://oag.ca.gov/privacy/ccpa — verbatim FAQ Section B.3 wording: "Businesses that sell personal information are subject to the CCPA's requirement to provide a clear and conspicuous 'Do Not Sell or Share My Personal Information' link on their website that allows you to submit an opt-out request."

**Who it covers**: for-profit businesses that do business in California and (a) had annual gross revenue above $26,625,000 in the previous calendar year ($28,488,750 from 1 January 2027), or (b) buy, sell or share the personal information of 100,000 or more consumers or households a year, or (c) get 50% or more of their annual revenue from selling or sharing it (Civil Code §1798.140(d); amounts: https://www.cppa.ca.gov/regulations/cpi_adjustment.html). Many small sites meet none of these. Code does not show it, so ask before raising this.

**The rule**: A covered business that sells personal information, or shares it for cross-context behavioural advertising, must let consumers opt out in one of three ways (CCPA regulations, https://cppa.ca.gov/regulations/pdf/ccpa_regs_coic.pdf): (1) a "Do Not Sell or Share My Personal Information" link in the header or footer of the homepage (§7013); (2) one "Your Privacy Choices" link with the official icon in the same place (§7015); (3) no link, if it handles opt-out signals from the browser without a charge, a change in the service or a pop-up in response (a "frictionless manner", §7025(f)-(g)). Opting out must not need an account (§7026(c)). Opt-out signals such as Global Privacy Control must be honoured in every case, and the site must show that it did so (§7025(c)). A "Limit the Use of My Sensitive Personal Information" link is needed only when sensitive information (precise geolocation, race, religion, health, biometrics and so on) is used beyond the purposes listed in §7027(m).

**Code patterns to flag**:
- A covered business shares data for cross-context behavioural advertising (Meta Pixel, Google Ads remarketing, programmatic ad networks) and offers none of the three opt-out routes
- Opt-out link that leads to a page which changes nothing, e.g. one that says "We don't sell your data" while ad tags still load
- Global Privacy Control signal (`Sec-GPC: 1`, `navigator.globalPrivacyControl`) ignored
- Cookie banner as the only opt-out (§7026(a)(4))
- Opt-out mechanism requires account creation (explicitly disallowed — "Businesses cannot require you to create an account in order to submit your request")
- Opting out takes more steps than opting in (§7004(a)(2))
- Sensitive personal information used beyond §7027(m) with neither the limit link nor "Your Privacy Choices"

**Correct pattern**:
```jsx
function SiteFooter() {
  return (
    <footer>
      <nav aria-label="Footer">
        <a href="/privacy">Privacy Policy</a>
        <a href="/do-not-sell">Do Not Sell or Share My Personal Information</a>
        {/* Only for uses beyond §7027(m): "Limit the Use of My Sensitive Personal Information" */}
        <a href="/contact">Contact</a>
      </nav>
    </footer>
  );
}

// /do-not-sell page
function DoNotSellPage() {
  // The code that loads ad tags must check the same two values.
  const [optedOut, setOptedOut] = useState(() => getOptOutCookie() || navigator.globalPrivacyControl === true);
  return (
    <main>
      <h1>Do Not Sell or Share My Personal Information</h1>
      <p>You can opt out of the sale or sharing of your personal information. No account required.</p>
      <p role="status">{optedOut ? "Your opt-out request is in effect on this browser." : ""}</p>
      <form onSubmit={(e) => { e.preventDefault(); setOptOutCookie(true); setOptedOut(true); }}>
        <button type="submit">Opt me out</button>
      </form>
      {/* Opting back in is a separate flow with a second confirmation (§7028(a)). */}
    </main>
  );
}
```

**Quick-fix hint**: Add a homepage footer link with the exact text "Do Not Sell or Share My Personal Information", or the single "Your Privacy Choices" link. Make the opt-out work without an account. Treat a [Global Privacy Control](https://globalprivacycontrol.org/) signal (`Sec-GPC: 1`) as an opt-out and show that it was applied.

**Consult counsel**: whether a business meets a threshold, and whether it "sells" or "shares" personal information under the CCPA's broad definitions (which include common third-party ad technology), requires legal review.

**See also**: **COMP-LEGAL-01** (this file, "GDPR Article 13 — disclose required information at point of data collection") — sibling regulatory regime; data-subject rights mechanisms compose across jurisdictions. **DP-CONSENT-*** (`dark-patterns/consent-privacy.md`) — dark-pattern variants of consent / opt-out mechanisms (asymmetric friction, pre-checked boxes, nested rejection) are DP-CONSENT findings on the manipulation axis; COMP-LEGAL-03 is the regulatory-mechanism-presence axis regardless of UX intent. **DP-LEGAL-06** (`dark-patterns/legal.md`, "GDPR Cookie Consent") — adjacent EU regulatory mechanism (cookie consent banners under ePrivacy Directive + GDPR).

---

### COMP-LEGAL-04: FTC Endorsement Guides — disclose material connections clearly + conspicuously

**Severity**: CRITICAL
**Authority**: FTC Act §5, as explained in the FTC Endorsement Guides, 16 CFR Part 255 (§255.5, "Disclosure of material connections")
**Source**: https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255 (16 CFR Part 255); FTC staff answers: https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking

**Who it covers**: advertisers, endorsers, and the agencies and review brokers between them, when the endorsement reaches US consumers (§255.1).

**The rule**: When an endorser has a connection to the seller that could affect how much weight people give the endorsement, and people would not expect it, the connection must be disclosed clearly and conspicuously. Payment, free or discounted products, and business, employment or family ties all count. Put the disclosure with the endorsement, in the same medium (a video needs it in the video, not only in the description), before or beside the content, in plain words ("Ad", "Sponsored", "Paid partnership with [brand]"). A platform's own label, such as one that shows only after expanding the post header, may not be enough alone. The same applies to affiliate links, employee reviews and review sites.

**Code patterns to flag**:
- Influencer-content management system that surfaces paid creator posts WITHOUT a "Sponsored" / "Paid partnership" badge on the post component itself (relying solely on platform-native indicators like Instagram's expandable header is insufficient)
- Affiliate link in a review or editorial piece with no plain statement, visible together with the link, that the publisher gets paid (e.g. "Paid link", or "I get commissions for purchases made through links in this post"). "Affiliate link" alone does not count: FTC staff say readers may not understand it.
- User-generated-content surface where employees can post product reviews without an "Employee review" badge
- Sponsored-content card that adopts the same visual treatment as organic content with no clear "Sponsored" badge above-the-fold
- Hashtag-based disclosure rendered inline at the END of caption text (`...all-day comfort and style #ad`) — `#ad` at the END is "buried" disclosure per FTC guidance; should appear BEFORE the content or visually distinct at the top

**Correct pattern**:
```jsx
function SponsoredContentCard({ post, sponsor }) {
  return (
    <article aria-labelledby={`post-${post.id}-title`}>
      <div className="sponsored-banner" role="note">
        <strong>Sponsored by {sponsor.name}</strong> · This is a paid partnership.
      </div>
      <h3 id={`post-${post.id}-title`}>{post.title}</h3>
      <p>{post.body}</p>
    </article>
  );
}

function AffiliateLink({ href, productName, children }) {
  return (
    <span>
      <a href={href} rel="sponsored noopener" target="_blank">{children}</a>
      <span className="affiliate-disclosure"> (paid link)</span>
    </span>
  );
}
```

**Quick-fix hint**: Add a visible disclosure at the same prominence as the endorsement: "Ad", "Sponsored" or "Paid partnership" for sponsored content, and "(paid link)" beside affiliate links or one plain commission statement that readers see together with them. Put it at the top of a post, not at the end. `rel="sponsored"` is a hint to search engines, not a disclosure; its absence is not a finding.

**Consult counsel**: the FTC has actively enforced against influencers, brands, and platforms for inadequate disclosure (e.g., Lord & Taylor 2016 settlement, CSGO Lotto 2017, multiple 2023 influencer warnings). Whether your content surfaces meet "clear and conspicuous" depends on the specific UI patterns + audience — counsel can advise on platform-specific (Instagram, TikTok, YouTube) acceptable forms.

**See also**: **DP-LEGAL-10** (`dark-patterns/legal.md`, "FTC Endorsement Guides — Sponsored Disclosure") — DP-LEGAL-10 covers the *manipulation* facet (sponsored content adopting organic visual treatment to deceive); COMP-LEGAL-04 covers the *disclosure-presence + placement* facet (is the disclosure present, in the same medium, before the endorsement content). Both rules apply: DP-LEGAL-10 triggers when disclosure is technically present but visually de-emphasized; COMP-LEGAL-04 triggers when disclosure is absent OR buried (end of long caption, expandable-only platform indicator).

---

### COMP-LEGAL-05: Children's privacy — verifiable parental consent for users below the consent-age threshold

**Severity**: CRITICAL
**Authority**: COPPA (Children's Online Privacy Protection Act, 15 U.S.C. §§6501-6506 + 16 CFR Part 312) for US users under 13; GDPR Article 8 for EU users below 13-16 (per Member State); Age Appropriate Design Code (UK ICO) for UK users under 18
**Source**: https://gdpr-info.eu/art-8-gdpr/ — verbatim GDPR Article 8(1) (preamble): "Where point (a) of Article 6(1) applies, in relation to the offer of information society services directly to a child, the processing of the personal data of a child shall be lawful where the child is at least 16 years old." Verbatim Article 8(1) (continuation): "Where the child is below the age of 16 years, such processing shall be lawful only if and to the extent that consent is given or authorised by the holder of parental responsibility over the child." Verbatim Article 8(2): "The controller shall make reasonable efforts to verify in such cases that consent is given or authorised by the holder of parental responsibility over the child, taking into consideration available technology." COPPA Rule: https://www.ecfr.gov/current/title-16/part-312; FTC staff answers (A.12, D.4, H.3): https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions

**Who it covers**: COPPA (US) covers commercial sites and services that are directed to children under 13, or that know a user is under 13. GDPR Article 8 (EU and UK) covers services offered directly to a child, and only where consent is the legal basis. The UK Age Appropriate Design Code covers online services likely to be used by under-18s in the UK. Code seldom shows the intended audience or the legal basis, so ask before raising this.

**The rule**: Decide which case applies. (1) Directed to children under 13: treat every visitor as a child, get verifiable parental consent before collecting personal information, and do not use an age screen to turn children away. (2) Mixed audience (directed to children, but they are not the main audience): you may ask for age first, neutrally, before collecting anything else, and remember the answer. (3) General audience: COPPA does not require asking for age; act once you know a user is under 13. In the EU and the UK, parental consent is needed only where consent is the legal basis, for children under 16 (a Member State may lower this to 13; the UK uses 13). "Personal information" under COPPA is broad: name, email, screen name, phone, photos, video, audio, geolocation, persistent identifiers such as a cookie ID, and any "information concerning the child... that the operator collects online from the child and combines with an identifier" (§312.2). Accepted ways to verify a parent include a signed consent form, a payment-card transaction that notifies the account holder, a call or video call with trained staff, and a check of the parent's government ID (§312.5(b)).

**Code patterns to flag**:
- Child-directed service that collects personal information before verifiable parental consent, or that uses an age screen to turn children away
- Age screen that is not neutral: an "I am 13 or older" checkbox, a default date that already qualifies, or text saying which age is needed
- Persistent identifiers (cookies, device IDs) of known under-13 users, or of any visitor to a child-directed service, used beyond support for internal operations (e.g. for behavioural advertising) without verifiable parental consent
- Content-moderation pipeline that flags user-reported "this user appears to be a minor" but has no actual-knowledge handling path triggering COPPA's consent flow + data-deletion for past collection

**Correct pattern**:
```jsx
// Mixed-audience services only. Ask first, before collecting anything else, and remember the answer.
function Signup() {
  const [under13, setUnder13] = useState(() => sessionStorage.getItem("under13")); // null | "true" | "false"

  function submitAge(e) {
    e.preventDefault();
    const answer = String(computeAge(new Date(e.currentTarget.elements.dob.value)) < 13);
    sessionStorage.setItem("under13", answer);
    setUnder13(answer);
  }

  if (under13 === null) {
    return (
      <form onSubmit={submitAge}>
        <label>Date of birth <input name="dob" type="date" autoComplete="bday" required /></label>
        <button type="submit">Continue</button>
      </form>
    );
  }
  return under13 === "true" ? <ParentalConsentFlow /> : <StandardSignup />;
}

// ParentalConsentFlow asks only for what is needed to reach the parent (§312.5(c)(1)),
// then verifies the parent with one of the methods in §312.5(b).
```

**Quick-fix hint**: First decide which case applies; only the mixed-audience case calls for an age screen. In the EU, use 16 as the consent age unless you know the Member State's own age. In the UK, follow the Age Appropriate Design Code: high-privacy defaults, profiling off by default, no nudging towards weaker privacy.

**Consult counsel**: COPPA + GDPR Article 8 + UK Age Appropriate Design Code have detailed jurisdiction-specific verification mechanism rules. Determine your service's "directed to children" status (FTC multi-factor test: subject matter, visual content, language, music, presence of child celebrities, ads marketed to children, etc.) with counsel; if directed, COPPA applies regardless of user-claimed age.

**See also**: **COMP-LEGAL-01** (this file, "GDPR Article 13 — disclose required information at point of data collection") — the notice duty also applies to children's data. **DP-LEGAL-13** (`dark-patterns/legal.md`, "US state unfair and deceptive practices laws") — state "Age Appropriate Design" acts (California AB 2273, parts enjoined as of March 2026; Maryland HB 603 / SB 571 of 2024) go further and cover users under 18.

---

### COMP-LEGAL-06: ADA Title III — public-accommodation digital accessibility (WCAG 2.1 AA as practical baseline)

**Severity**: CRITICAL
**Authority**: Americans with Disabilities Act (ADA) Title III, 42 U.S.C. §§12181-12189 (public accommodations); DOJ April 2024 Final Rule under Title II for state/local governments, 28 CFR §35.200 (adopts WCAG 2.1 AA; compliance dates 26 April 2027 for governments serving 50,000 or more people, 26 April 2028 for smaller ones and special district governments, as moved in April 2026: https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm); standing DOJ position that Title III applies to private-business websites of public accommodations
**Source**: https://www.ada.gov/resources/web-guidance/ (DOJ, "Guidance on Web Accessibility and the ADA", March 2022 — states DOJ has no Title III regulation setting detailed web standards and that existing technical standards such as WCAG provide helpful guidance)

**Who it covers**: US businesses open to the public in one of the twelve categories of 42 U.S.C. §12181(7), such as hotels, restaurants, shops, banks, healthcare, private schools, theaters and museums. Courts disagree on whether a business with no physical place counts. Code seldom shows what the business is, so ask before raising this.

**The rule**: The websites and apps of a public accommodation must be accessible to people with disabilities. Title III sets no technical standard, and DOJ has issued no Title III web regulation; its Title II rule, for state and local governments only, adopts WCAG 2.1 Level AA. Courts have not adopted WCAG as the legal test: *Robles v. Domino's Pizza* (9th Cir. 2019) held that the ADA applies to a website and app with a nexus to a physical place of public accommodation and left conformance to be decided on the facts. In practice, plaintiffs, settlements and consent decrees use WCAG 2.x Level AA as the benchmark, which makes it the practical target. Seyfarth Shaw counted 13,187 federal website-accessibility lawsuits in 2018-2022 and 3,117 in 2025; in 2022 most were in New York, then Florida, Pennsylvania and California (https://www.adatitleiii.com/2026/03/federal-court-website-accessibility-lawsuit-filings-bounce-back-in-2025/, https://www.adatitleiii.com/2023/01/plaintiffs-set-a-new-record-for-website-accessibility-lawsuit-filings-in-2022/).

**Code patterns to flag**:
- Site or app of a public accommodation that fails a WCAG Level A or AA criterion: name the criterion and the element

**Correct pattern**:
- Conformance: audit against every WCAG 2.1 (or 2.2) Level A and AA criterion. The rules in `.aivv/standards/accessibility/` are a code-review subset, not a conformance test.
- Good practice, not a legal duty: an accessibility statement with a contact address, a yearly audit plus automated scans in CI, and a set time for answering reported problems.

**Quick-fix hint**: Run an `axe-core` or Lighthouse scan, then check by hand the criteria a scan cannot test. Fix Level A and AA failures first.

**Consult counsel**: Title III website lawsuits depend on the jurisdiction. Counsel familiar with them can advise on whether your business is a public accommodation, on the wording of an accessibility statement, and on how to answer a demand letter.

**See also**: **A11Y-*** (`accessibility/`) — a code-reviewable subset of WCAG 2.1/2.2 Level A and AA. Passing it is not WCAG conformance; do not present it as lower legal risk. **COMP-WCAG-AAA-01..15** (`compliance/wcag-aaa.md`) — AAA goes beyond the practical target here; those findings are MINOR unless the project declares AAA conformance.

---

### COMP-LEGAL-07: Section 508 — US federal procurement accessibility minimum (revised 2018, WCAG 2.0 AA)

**Severity**: CRITICAL
**Authority**: Section 508 of the Rehabilitation Act of 1973 (29 U.S.C. §794d), as amended by the Workforce Investment Act of 1998; Section 508 Refresh Final Rule (Jan 2017 / effective Jan 2018, "ICT Final Rule") which adopts WCAG 2.0 Level A and AA as the technical standard for electronic content
**Source**: https://www.section508.gov/manage/laws-and-policies/ + https://www.access-board.gov/ict/

**Who it covers**: US federal agencies, and through their purchasing the vendors that sell or build technology for them. Ask whether the product has a federal customer before raising this. Recipients of federal funding are covered by Section 504, not 508 (HHS-funded: WCAG 2.1 Level A and AA by 11 May 2027, or by 10 May 2028 with fewer than 15 employees, https://www.govinfo.gov/content/pkg/FR-2026-05-11/html/2026-09266.htm).

**The rule**: Information and communications technology that US federal agencies buy, build, maintain or use (websites, web applications, software, electronic documents, multimedia) must conform to WCAG 2.0 Level A and AA. This includes (a) software running on federal infrastructure, (b) web applications federal employees use in their jobs (HR systems, productivity tools, internal apps), and (c) software sold to federal agencies through GSA schedules or direct procurement. Vendors document conformance in a VPAT (Voluntary Product Accessibility Template), now at version 2.5, which agencies ask for when they buy.

**Code patterns to flag**:
- Product sold to federal agencies with no VPAT 2.5 (or successor template) covering WCAG 2.0 Level A and AA
- Application for a federal customer that fails a WCAG 2.0 Level A or AA criterion: name the criterion and the element
- VPAT that claims support for a criterion the product is known to fail
- US federal RFP response that claims Section 508 conformance with no VPAT behind it

**Quick-fix hint**: For products sold to federal agencies, keep a current VPAT (template: https://www.itic.org/voluntary-product-accessibility-template-vpat/). Run an axe-core or Lighthouse scan, then check every WCAG 2.0 Level A and AA criterion by hand. Record the status of each; mark "Does Not Support" where a defect exists and say when it will be fixed. Update the VPAT when the product changes.

**Consult counsel**: Counsel familiar with federal acquisition rules (FAR Subpart 39.2) can advise on (a) VPAT requirements per agency, (b) GSA's Accessibility Requirements Tool (https://www.section508.gov/blog/Accessibility-Requirements-Tool-is-Live/), (c) state-level parallels (California Government Code §11135, Texas Government Code §2054.451).

**See also**: **COMP-LEGAL-06** (this file, "ADA Title III — public-accommodation digital accessibility") — Title III is about private businesses open to the public; Section 508 is about technology for federal agencies. **A11Y-001..074** (`accessibility/`) — a code-review subset that does not cover every WCAG 2.0 A and AA criterion; passing it is not evidence for a VPAT.

---

### COMP-LEGAL-08: GDPR Article 20 — provide data portability mechanism (structured, machine-readable export)

**Severity**: CRITICAL
**Authority**: EU GDPR Regulation (EU) 2016/679, Article 20 ("Right to data portability")
**Source**: https://gdpr-info.eu/art-20-gdpr/ — verbatim Article 20(1): "The data subject shall have the right to receive the personal data concerning him or her, which he or she has provided to a controller, in a structured, commonly used and machine-readable format and have the right to transmit those data to another controller without hindrance from the controller to which the personal data have been provided, where: (a) the processing is based on consent pursuant to point (a) of Article 6(1) or point (a) of Article 9(2) or on a contract pursuant to point (b) of Article 6(1); and (b) the processing is carried out by automated means." Verbatim Article 20(2): "In exercising his or her right to data portability pursuant to paragraph 1, the data subject shall have the right to have the personal data transmitted directly from one controller to another, where technically feasible."

**Who it covers**: anyone who processes personal data and is established in the EU, or offers goods or services to people in the EU or monitors their behaviour there (GDPR Article 3; the UK GDPR has the same rule for the UK). It applies only to data the person provided, processed by automated means on the basis of consent or a contract. Code does not show the legal basis, so ask before raising this.

**The rule**: A person can ask for the personal data they provided in a structured, commonly used and machine-readable format (JSON, CSV or XML, not a PDF report or a screenshot), and can have it sent directly to another controller where technically feasible. The controller must answer without undue delay and within one month, extendable by two for complex requests (Article 12(3)). The GDPR does not require a self-service button: in-app export is good practice, and a working email address or web form is a valid route (Recital 59).

**Code patterns to flag**:
- No way at all to ask for a copy of the data: no export function, and no email address or form named for it
- Export mechanism that produces only PDF reports or screenshots (not structured/machine-readable)
- Export that only includes user-visible profile fields, missing the broader scope of "personal data provided by the data subject" (which can include uploaded content, behavioral data the user originated, comments/messages they authored)

**Quick-fix hint**: Give people a way to ask; a "Download my data" button in account settings is the simplest. Export JSON, CSV or XML with the data the person provided: profile fields, uploads, comments and messages, and activity they generated, not analytics derived from it.

**Consult counsel**: Article 20 scope ("data provided by the data subject") is narrower than Article 15 (right of access). Determine what counts as "provided" vs. "observed" vs. "derived" with counsel — the export scope is jurisdiction- + interpretation-specific.

**See also**: **COMP-LEGAL-02** (this file, "GDPR Article 17 — provide a working 'right to erasure' mechanism") — the related right to erasure. **COMP-LEGAL-01** (this file, "GDPR Article 13 — disclose required information at point of data collection") — the notice must mention the right to data portability.

---

### COMP-LEGAL-09: EU Accessibility Act 2025 — accessibility requirements for in-scope products + services (applies from 28 June 2025)

**Severity**: CRITICAL
**Authority**: Directive (EU) 2019/882 ("European Accessibility Act" / EAA): in force 27 June 2019, national law due by 28 June 2022, applies from 28 June 2025 (some transition to 28 June 2030, Article 32)
**Source**: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32019L0882 (Directive 2019/882 official text)

**Who it covers**: makers, importers and sellers of the listed products, and providers of the listed services, for consumers in the EU. Service providers with fewer than 10 staff and a turnover or balance sheet total of at most EUR 2 million are exempt; products from companies of that size are not. Code does not show company size, so ask before raising this.

**The rule**: Since 28 June 2025 the following must meet the accessibility requirements in Annex I. Products: (a) consumer general-purpose computer hardware and operating systems; (b) payment terminals and self-service terminals (ATMs, ticketing, check-in, information); (c) consumer devices for electronic communications (smartphones etc.); (d) consumer devices for audiovisual media (smart TVs, set-top boxes); (e) e-readers. Services: (f) **e-commerce**: any service offered at a distance through a website or app with a view to concluding a consumer contract (bookings, subscriptions and tickets, not only retail); (g) consumer banking; (h) e-books and their software; (i) electronic communications services; (j) services giving access to audiovisual media (apps, websites, programme guides; not the programmes); (k) websites, apps, e-tickets and travel information of air, bus, rail and waterborne passenger transport (urban, suburban and regional transport: self-service terminals only). EN 301 549 V4.1.1, which uses WCAG 2.2, is the relevant standard. A standard gives a presumption of conformity only once it is cited in the Official Journal under this Directive, and none was as of December 2026 (check https://single-market-economy.ec.europa.eu/single-market/goods/european-standards/harmonised-standards_en). EN 301 549 V3.2.1 (WCAG 2.1 AA) is cited only for public-sector sites, under Directive (EU) 2016/2102.

**Code patterns to flag**:
- In-scope website or app that fails a WCAG 2.2 Level A or AA criterion: name the criterion and the element (Annex I, Section III asks for perceivable, operable, understandable and robust)
- In-scope service with no public explanation of how it meets the requirements (Article 13(2), Annex V)
- E-reader / EPUB-reader app or web component without accessibility metadata + reading-mode features (TTS support, navigation, font size, contrast)
- Smart-TV or audiovisual-media app lacking required accessibility features (captions display, audio description support, subtitle controls)

**Quick-fix hint**: Audit the service against EN 301 549 / WCAG 2.2 AA and fix the failures. Explain how it meets the requirements in the terms and conditions or an equivalent public document (Annex V). Add the Annex I requirements for the service type (e.g. e-books: accessibility metadata, and files that do not block assistive technology).

**Consult counsel**: National-law transposition varies across EU Member States — penalties + enforcement bodies differ. Counsel familiar with the specific Member State's implementing law (e.g. Germany's BFSG; France's Law 2023-171, Article 16, and Decree 2023-931; Spain's Law 11/2023, Title I) can advise on (a) Member-State-specific scoping + exemptions, (b) the conformity-assessment + market-surveillance procedure, (c) labeling + accessibility statement requirements per Member State.

**See also**: **COMP-LEGAL-06** (this file, "ADA Title III — public-accommodation digital accessibility") — the comparable US law for private businesses. **A11Y-001..074** (`accessibility/`) — covers part of the technical requirements; passing it is not conformance with EN 301 549.
