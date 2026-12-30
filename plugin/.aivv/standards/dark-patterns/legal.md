# Dark Patterns — what a law forbids (DP-LEGAL-01..14)

Part of [.aivv/standards/dark-patterns/](README.md).

These rules cite a law or the body that enforces it, so their findings count as law (L1, defined in `skills/aivv-fix/references/polish-and-l1-source-policy.md`) and are shown whatever the severity threshold. The [project context](../../../skills/methodology/references/severity-confidence.md#impact--likelihood-and-project-context) decides whether a finding keeps its `CRITICAL`.

Each rule says who the law covers. Where that depends on something a code review cannot see, such as company size, kind of service or legal basis, report the finding as a question (`clarification-needed`). This is what "ask before raising this" means below. Where the law does not apply, the DP-* rule for the same pattern still does.

### DP-LEGAL-01: US easy-cancellation obligation (ROSCA / FTC Act §5 / state auto-renewal laws)

**Severity**: CRITICAL
**Rationale**: US law requires a simple way to stop recurring charges, and the FTC and state enforcers treat cancellation that is harder than sign-up as unlawful; several state automatic-renewal laws require online cancellation for online sign-ups. ROSCA violations carry civil penalties. Status note: the FTC's 2024 "Click-to-Cancel" amendments to the Negative Option Rule were vacated by the US Court of Appeals for the Eighth Circuit on 8 July 2025 (*Custom Communications, Inc. v. FTC*, No. 24-3137) before they took effect; the FTC opened a new rulemaking (ANPRM, March 2026). The easy-cancellation obligation currently rests on ROSCA (15 U.S.C. §8403, "simple mechanisms" to stop recurring charges), FTC Act §5 enforcement, and state automatic-renewal laws (e.g., California's, which requires online cancellation for online sign-ups). Check current status with counsel.
**Source**: Restore Online Shoppers' Confidence Act (ROSCA), 15 U.S.C. §§8401-8405 — https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act; FTC Negative Option Rule page (rulemaking status) — https://www.ftc.gov/legal-library/browse/rules/negative-option-rule

**Who it covers**: sellers that charge US consumers on a recurring basis for something sold online (ROSCA), and sellers to consumers in a state with its own automatic-renewal law. For consumers in the EU and the UK use DP-LEGAL-14.

**The rule**: subscription cancellation must be available in the same channel and with at least the same ease as signup. Where no law applies, use DP-SUB-01.

**Code patterns to flag**:
- Web signup + no web cancel path
- "Call to cancel" requirement when signup was self-service
- Cancel flow with more steps than sign-up, not counting one confirmation

**Correct pattern**: symmetric signup / cancel channel + ease; documented cancellation flow.

**Quick-fix hint**: compare signup vs cancel flows for channel + click parity.

**See also**: **COMP-LEGAL-02** (`compliance/legal-risk.md`, "GDPR Article 17 — provide a working 'right to erasure' mechanism") — that rule is about erasing data, this one about stopping charges. Cite both only when one flow does both.

---

### DP-LEGAL-02: FTC Channel-Asymmetric Cancellation

**Severity**: CRITICAL
**Rationale**: FTC enforcement (under ROSCA and FTC Act §5) has specifically targeted services that require phone-cancellation after online-signup, and state automatic-renewal laws such as California's require online cancellation for online sign-ups. Direct enforcement risk. The 2024 federal Click-to-Cancel rule that would have mandated same-channel cancellation was vacated in July 2025 (see DP-LEGAL-01).
**Source**: ROSCA, 15 U.S.C. §§8401-8405 — https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act

**Who it covers**: sellers that charge US consumers on a recurring basis for something sold online (ROSCA), and sellers to consumers in a state with its own automatic-renewal law.

**The rule**: offer cancellation in the same channel as sign-up; treat channel-asymmetric cancellation as high legal risk under ROSCA and state automatic-renewal laws. Where no law applies, use DP-SUB-04.

**Code patterns to flag**:
- Cancel UI that opens a `tel:` link as the only way to cancel
- "Please email cancel@example.com" without in-app cancel option (unless the link opens a ready-to-send termination email that needs no more information, which California accepts)

**Correct pattern**: in-app cancel button that performs the cancellation.

**Quick-fix hint**: cancel flow — verify in-channel completion.

**See also**: **COMP-LEGAL-02** (`compliance/legal-risk.md`, "GDPR Article 17 — provide a working 'right to erasure' mechanism") — that rule is about erasing data, this one about stopping charges. Cite both only when one flow does both.

---

### DP-LEGAL-03: FTC Misrepresentation of Pricing

**Severity**: CRITICAL
**Rationale**: FTC enforces against pricing misrepresentations — hidden fees, fake discounts, drip pricing — across multiple enforcement actions.
**Source**: FTC Online Advertising — https://www.ftc.gov/business-guidance/advertising-marketing/online-advertising-marketing; FTC rule on unfair or deceptive fees, 16 CFR Part 464 — https://www.ecfr.gov/current/title-16/part-464

**Who it covers**: sellers to US consumers (FTC Act §5). The fee rule in 16 CFR Part 464 covers only live-event tickets and short-term lodging.

**The rule**: mandatory fees are in the headline price from the first step. Taxes follow local law: normally added at checkout in the US, included for consumers in the EU and UK. In the US, shipping and government charges may be listed separately if people see them before they order (16 CFR 464.1 and 464.2(c)).

**Code patterns to flag**:
- Hidden mandatory fees added at last step (see DP-PRICE-01)
- Fictitious anchor pricing (see DP-PRICE-03)

**Correct pattern**: price with all mandatory fees shown prominently at every step.

**Quick-fix hint**: pricing-display chain — verify mandatory fees are included at all steps.

---

### DP-LEGAL-04: FTC Trial-to-Paid Disclosure

**Severity**: CRITICAL
**Rationale**: The FTC has enforced disclosure requirements for free-trial-to-paid conversions, principally under ROSCA (clear disclosure of material terms and express informed consent before charging) and FTC Act §5; state automatic-renewal laws add their own disclosure and reminder rules.
**Source**: ROSCA, 15 U.S.C. §§8401-8405 — https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act; California, Business and Professions Code §17602(b), (g) and (h) — https://california.public.law/codes/business_and_professions_code_section_17602; UK guidance on subscription contracts, section 4.4 — https://assets.publishing.service.gov.uk/media/6b198c6032c9f5eec411ecb6/subscription-contracts-rules-guidance.pdf

**Who it covers**: sellers that charge US consumers again after an online trial or through automatic renewal (ROSCA), and sellers to consumers in a state with its own automatic-renewal law. The UK reminders: sellers to consumers in the UK, for contracts made from 1 January 2027.

**The rule**: disclose the price after the trial and how often it is charged, clearly, at the point of sale; get express informed consent before charging; and offer a simple way to cancel. ROSCA asks for no reminder. California does: 3 to 21 days before a free or discounted period of more than 31 days ends, 15 to 45 days before a plan of a year or longer renews, once a year while such a plan or a continuing service runs, and 7 to 30 days before a new fee. So does the UK: before a free or cheaper period ends, about every 6 months while a plan goes on, and twice before it renews for 12 months or longer.

**Code patterns to flag**:
- Trial signup without post-trial price disclosed at same prominence (see DP-PRICE-08)
- Charge after the trial without express consent to the later price
- Automatic renewal that is pre-selected or not disclosed at the order button (see DP-SUB-05)
- No reminder where a law requires one, for example for a yearly plan that renews for people in California. A billing service can send it: if the code does not show that, ask

**Correct pattern**: prominent disclosure and express consent at signup, simple cancellation, and a reminder before the charge (at least 3 days before is good practice where no law says when).

**Quick-fix hint**: trial signup — verify disclosure, consent and cancellation; then add the reminder.

---

### DP-LEGAL-05: GDPR Article 7 — Active Consent

**Severity**: CRITICAL
**Rationale**: GDPR Article 7 requires consent to be active, unambiguous, freely given, and as easy to withdraw as to give. Fines go up to EUR 20 million or 4% of worldwide annual turnover, whichever is higher (Article 83(5)).
**Source**: GDPR Article 7 — https://gdpr-info.eu/art-7-gdpr/

**Who it covers**: anyone who processes personal data and is established in the EU, or offers goods or services to people in the EU or monitors their behaviour there (GDPR Article 3; the UK GDPR has the same rule for the UK), and only where consent is the legal basis.

**The rule**: consent is opt-in, not opt-out, and freely given. Cookie banners belong to DP-LEGAL-06, withdrawal of consent to DP-LEGAL-09.

**Code patterns to flag**:
- Consent box that is pre-checked or missing, for example for marketing emails that rely on consent
- Bundled consent (see DP-CONSENT-10)

**Correct pattern**: active opt-in that people can refuse.

**Quick-fix hint**: consent forms — verify Article 7 conformance.

**See also**: **COMP-LEGAL-01** (`compliance/legal-risk.md`, "GDPR Article 13 — disclose required information at point of data collection") — covers the information that has to be given with the request; DP-LEGAL-05 covers the consent itself. Both can apply to one form.

---

### DP-LEGAL-06: GDPR Cookie Consent

**Severity**: CRITICAL
**Rationale**: Storing or reading non-essential information on a user's device needs prior consent (ePrivacy Directive, Article 5(3)) that meets the GDPR standard: no pre-ticked boxes and no tracking before consent. Most EU authorities also expect a way to refuse on every layer that has a consent button. They agree that no single colour or contrast standard can be imposed on all banners.
**Source**: Directive 2002/58/EC, Article 5(3) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32002L0058; EDPB Cookie Banner Taskforce report, paragraphs 8, 14, 17 and 18 — https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf

**Who it covers**: sites and apps that store or read non-essential information on the devices of users in the EU, or in the UK (PECR). Each Member State has its own implementing law.

**The rule**: cookie consent meets GDPR / ePrivacy standards. Where no law applies, use DP-CONSENT-01 to -04 and -08.

**Code patterns to flag**:
- Non-essential cookies pre-checked (DP-CONSENT-01)
- Tracking scripts before consent (DP-CONSENT-08)
- "Necessary" misclassification (DP-CONSENT-03)
- Consent button without a refusal on the same layer (DP-CONSENT-04), or with one that users do not see or cannot read (DP-CONSENT-02)

**Correct pattern**: a banner that offers refusal wherever it offers consent, and loads tracking only after consent.

**Quick-fix hint**: cookie-consent system — check what loads before consent, what is pre-ticked, and where refusal is offered.

**See also**: **COMP-LEGAL-03** (`compliance/legal-risk.md`, "CCPA / CPRA — provide a 'Do Not Sell or Share My Personal Information' link") — California uses opt-out where the EU uses opt-in; a business covered by both needs both.

---

### DP-LEGAL-07: EU DSA Article 25 — Online Interface Design

**Severity**: CRITICAL
**Rationale**: Article 25(1) forbids providers of online platforms from designing, organising or operating their interfaces in a way that deceives or manipulates users or impairs their free and informed decisions. Article 25(2) excludes practices covered by the Unfair Commercial Practices Directive or the GDPR.
**Source**: Regulation (EU) 2022/2065, Articles 3(i), 19 and 25, recital 67 — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2065

**Who it covers**: providers of online platforms, which store their users' content and show it to the public (marketplaces, social networks, app stores). It does not cover a trader's own shop, an ordinary website, or a site where user content is a minor extra such as comments. Micro and small providers (fewer than 50 staff and at most EUR 10 million turnover or balance sheet total) are exempt. Ask what the service is and how large the provider is before raising this.

**The rule**: an online platform's interface does not deceive or manipulate its users. For a trader's own site, cite the Unfair Commercial Practices Directive (2005/29/EC, Articles 5-9 and Annex I) with the DP-* rule instead. For consent UI, cite DP-LEGAL-05, -06 or -09.

**Code patterns to flag**:
- One choice made so prominent that it steers users to what serves the platform rather than them: sharing data, paying, staying. An ordinary main button next to a secondary one ("Publish", "Save draft") is no finding
- The same question asked again after the user has answered it, for example in pop-ups
- Ending the service harder than joining it

**Correct pattern**: choices of equal weight where the platform gains from one of them; answers remembered; leaving as easy as joining.

**Quick-fix hint**: check each decision the platform asks of its users against these patterns. Article 25(3) names them as subjects for guidelines of the Commission.

---

### DP-LEGAL-08: GDPR Article 13 — Transparency at Collection

**Severity**: CRITICAL
**Rationale**: Article 13 information must be easy to find and understand (Article 12(1)): who controls the data, why and on what basis, for how long, and what rights the person has.
**Source**: GDPR Articles 12(1) and 13 — https://gdpr-info.eu/art-12-gdpr/, https://gdpr-info.eu/art-13-gdpr/

**Who it covers**: anyone who processes personal data and is established in the EU, or offers goods or services to people in the EU or monitors their behaviour there (GDPR Article 3; the UK GDPR has the same rule for the UK).

**The rule**: people can see and understand the privacy information when they give their data. A notice or link that is missing altogether belongs to COMP-LEGAL-01. Where no law applies, use DP-CONSENT-07.

**Code patterns to flag**:
- Privacy link or notice present, but styled, placed or worded so that people miss it

**Correct pattern**: a privacy link as visible as the other links on the page, with a plain name such as "Privacy".

**Quick-fix hint**: data-collection forms — verify that the privacy link can be seen and understood.

**See also**: **COMP-LEGAL-01** (`compliance/legal-risk.md`, "GDPR Article 13 — disclose required information at point of data collection") — covers a notice that is missing or incomplete; DP-LEGAL-08 covers one that is present but hidden or misleading.

---

### DP-LEGAL-09: GDPR Article 7(3) — Withdrawal as Easy as Consent

**Severity**: CRITICAL
**Rationale**: Article 7(3): "It shall be as easy to withdraw as to give consent." Without that, the consent is not valid.
**Source**: GDPR Article 7 — https://gdpr-info.eu/art-7-gdpr/; EDPB Guidelines 05/2020 on consent, paragraphs 113 to 116 — https://www.edpb.europa.eu/system/files/documents/files/file1/edpb_guidelines_202005_consent_en.pdf; EDPB Cookie Banner Taskforce report, paragraphs 32 and 35 — https://www.edpb.europa.eu/system/files/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf

**Who it covers**: anyone who processes personal data and is established in the EU, or offers goods or services to people in the EU or monitors their behaviour there (GDPR Article 3; the UK GDPR has the same rule for the UK), and only where consent is the legal basis.

**The rule**: people can withdraw at any time, in the same website, app or account, as easily as they agreed. For cookies, the EU authorities name an icon that is always visible, or a link in a visible, usual place. The click that opens the choices again is no breach by itself; a long or hidden path can be one. Where no law applies, use DP-CONSENT-09.

**Code patterns to flag**:
- No link or icon that opens the cookie choices again, or one that leads only to a text
- No way to withdraw another consent, or only by writing an email, by phone or after a sign-in that agreeing did not need

**Correct pattern**: a "Cookie settings" link in the footer of every page that opens the same choices.

**Quick-fix hint**: find where the consent is stored; check that people can open and change it again.

**See also**: **COMP-LEGAL-02** (`compliance/legal-risk.md`, "GDPR Article 17 — provide a working 'right to erasure' mechanism") — DP-LEGAL-09 covers GDPR Article 7(3) consent-withdrawal (stops FUTURE processing); COMP-LEGAL-02 covers GDPR Article 17 right-to-erasure (deletes PAST data). The two rights are distinct but complementary — a user wanting to fully sever the data relationship needs both withdrawal (stops new collection) and erasure (deletes existing records). Both rules apply.

---

### DP-LEGAL-10: FTC Endorsement Guides — Sponsored Disclosure

**Severity**: CRITICAL
**Rationale**: The FTC Endorsement Guides call for clear disclosure of paid endorsements, sponsorships and incentivized reviews. A separate rule, 16 CFR Part 465, bans fake reviews (§465.2), paying for reviews with a given sentiment (§465.4), undisclosed insider reviews (§465.5), suppressing reviews (§465.7) and fake follower counts (§465.8).
**Source**: FTC Endorsements — https://www.ftc.gov/business-guidance/advertising-marketing/endorsements-influencers-reviews; 16 CFR Part 465 — https://www.ecfr.gov/current/title-16/part-465

**Who it covers**: advertisers, endorsers, and the agencies and review brokers between them, when the endorsement or review reaches US consumers.

**The rule**: the disclosure on sponsored content and paid endorsements is as noticeable as the content itself. A disclosure that is missing altogether belongs to COMP-LEGAL-04. Where no law applies, use DP-SOCIAL-01.

**Code patterns to flag**:
- "Sponsored" label present but styled to be missed (tiny, low contrast, away from the content)
- Label on incentivized reviews that readers see only after opening or hovering over something

**Correct pattern**: clear, persistent, visible disclosure badges.

**Quick-fix hint**: sponsored-content components — verify disclosure rendering.

**See also**: **COMP-LEGAL-04** (`compliance/legal-risk.md`, "FTC Endorsement Guides — disclose material connections clearly + conspicuously") — covers a disclosure that is missing or in the wrong place; DP-LEGAL-10 covers one that is present but played down.

---

### DP-LEGAL-11: FTC Green Guides — Environmental Claims

**Severity**: CRITICAL
**Rationale**: The FTC Green Guides (16 CFR Part 260) are guidance, enforced through FTC Act §5; they say marketers should not make unqualified general environmental claims. In the EU, generic claims without recognised excellent environmental performance, and neutrality claims based on offsets, are banned since 27 September 2026.
**Source**: 16 CFR Part 260 — https://www.ecfr.gov/current/title-16/part-260; Directive (EU) 2024/825, Annex — https://eur-lex.europa.eu/eli/dir/2024/825/oj

**Who it covers**: anyone who markets to US consumers (FTC Act §5) or to consumers in the EU (Directive 2005/29/EC as amended).

**The rule**: environmental claims ("eco-friendly", "biodegradable", "recyclable", "carbon-neutral") are specific and backed by evidence. Where no law applies, use DP-PR-01.

**Code patterns to flag**:
- Generic "eco-friendly" badge without specific qualification
- Product called carbon or climate neutral because of offsets (banned in the EU; needs reliable evidence in the US)

**Correct pattern**: specific, qualified, verifiable environmental claims.

**Quick-fix hint**: environmental-claim badges — verify specificity + backing.

---

### DP-LEGAL-12: FTC Health Claims Disclosure

**Severity**: CRITICAL
**Rationale**: Health-related claims (efficacy, treatment, prevention) carry FTC + FDA enforcement risk; "supports immunity" / "boosts metabolism" without backing is enforceable.
**Source**: FTC Health Claims — https://www.ftc.gov/business-guidance/advertising-marketing/health-claims

**Who it covers**: anyone who advertises health benefits to US consumers (FTC Act §5); FDA rules also apply to drugs, medical devices and supplements.

**The rule**: health claims tied to scientific evidence; disclaimers visible; FDA-cleared device claims marked accurately.

**Code patterns to flag**:
- Copy that promises to treat, cure or prevent something, or a clinical effect. The evidence is seldom in the code: ask for it (`clarification-needed`)
- "Doctor-recommended" without a word on who recommends it

**Correct pattern**: claims tied to evidence; disclaimers prominent.

**Quick-fix hint**: health / wellness product copy — verify evidence backing.

---

### DP-LEGAL-13: US state unfair and deceptive practices laws

**Severity**: CRITICAL
**Rationale**: State laws against unfair and deceptive practices, such as California's UCL (Business and Professions Code §17200) and New York's GBL §349, can cover dark patterns that no specific federal rule covers. Since 17 February 2026 the New York Attorney General can also act against unfair and abusive practices under §349 (FAIR Business Practices Act).
**Source**: New York S8416 of 2025 — https://www.nysenate.gov/legislation/bills/2025/S8416; New York Attorney General — https://ag.ny.gov/press-release/2025/attorney-general-james-senator-comrie-and-assemblymember-lasher-celebrate

**Who it covers**: businesses that deal with consumers in the state. The laws differ, so ask which states the product serves before raising this.

**The rule**: a dark pattern that no federal rule covers may still break a state law.

**Code patterns to flag**:
- Never raise this rule alone: name the state law and the DP-* pattern it covers

**Correct pattern**: the DP-* pattern is removed.

**Quick-fix hint**: fix the DP-* pattern itself.

**See also**: **COMP-LEGAL-05** (`compliance/legal-risk.md`, "Children's privacy — verifiable parental consent for users below the consent-age threshold") — covers COPPA and GDPR Article 8. State "Age Appropriate Design" acts (California AB 2273, parts enjoined as of March 2026; Maryland HB 603 / SB 571 of 2024) go further and cover users under 18.

---

### DP-LEGAL-14: Ending a contract in the EU and the UK

**Severity**: CRITICAL
**Rationale**: Germany, France and the UK say how consumers must be able to end a running contract online, and EU law how they withdraw from a new one. These laws ask for other things than US law. In Germany, customers may leave at any time and without notice as long as the button is missing (§ 312k(6) BGB).
**Source**: Germany: § 312k BGB — https://www.buzer.de/312k_BGB.htm; Federal Court of Justice, I ZR 200/25 (nothing else on the confirmation page) — https://www.vzbv.de/urteile/kuendigen-ohne-tricks, and I ZR 243/25 (apps) — https://www.ra-plutte.de/bgh-kuendigungsbutton-gilt-auch-fuer-apps/; Nuremberg Higher Regional Court, 3 U 2214/23 (no sign-in) — https://www.it-recht-kanzlei.de/olg-nuernberg-kuendigungsbutton-nutzeraccount.html. France: Consumer Code, L. 215-1-1 and D. 215-1 to D. 215-3, as explained by the national consumer institute — https://www.inc-conso.fr/content/vous-pouvez-resilier-votre-contrat-dabonnement-en-quelques-clics. UK: Digital Markets, Competition and Consumers Act 2024, section 260 — https://www.legislation.gov.uk/ukpga/2024/13/section/260, and the guidance, section 4.5 — https://assets.publishing.service.gov.uk/media/6b198c6032c9f5eec411ecb6/subscription-contracts-rules-guidance.pdf. EU: Directive 2011/83/EU, Article 11a — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32023L2673

**Who it covers**: businesses that let consumers in Germany, France or the UK conclude paid contracts online that run over time (subscriptions, memberships, tariffs). Germany leaves out financial services; the UK rules apply to contracts made from 1 January 2027. Article 11a covers online contracts with consumers in the EU that carry a right of withdrawal, since 19 June 2026. Ask which countries the product serves before raising this.

**The rule**:
- Germany: a button "Verträge hier kündigen", or words as clear, that opens a page with a short form and a second button "jetzt kündigen". Both are always there, easy to reach and need no sign-in. The page holds nothing but what the law lists: no offer, no pause. An app that knows its user may show the button only to people who have such a contract.
- France: a function "résilier votre contrat", or words as clear, that is easy to find. Nobody has to create an account for it.
- UK: people can end the contract online without unnecessary steps, and the page where they would look says how. An email address alone is not enough.
- EU: a function "withdraw from contract here", or words as clear, that is easy to find as long as people can withdraw, with a button "confirm withdrawal". The receipt gives its content, date and time.

**Code patterns to flag**:
- A paid plan for people in Germany or France without such a function
- The German button only after a sign-in, or an offer to stay on the page behind it
- An email address or a phone number as the only way out for people in the UK
- A shop for people in the EU with nothing that lets them withdraw online

**Correct pattern**: a plainly named link in the footer that opens a short form (name, contract, date, email) with one button.

**Quick-fix hint**: ask for the countries, then look for each function in the footer and in the account.

**See also**: DP-LEGAL-01 for the US, DP-SUB-01 where no law applies.
