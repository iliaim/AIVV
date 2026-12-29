# Dark Patterns — Dark-PR / washing (DP-PR-01..08)

Part of [.aivv/standards/dark-patterns/](README.md).

### DP-PR-01: Greenwashing in product copy

**Severity**: MAJOR
**Rationale**: Green claims without evidence mislead buyers. In the US, the FTC Green Guides apply. In the EU, generic green claims without recognised excellent environmental performance, and claims that a product is neutral because of offsets, are banned since 27 September 2026.
**Source**: FTC Green Guides — https://www.ftc.gov/business-guidance/advertising-marketing/environmental-marketing; Directive (EU) 2024/825 — https://eur-lex.europa.eu/eli/dir/2024/825/oj

**The rule**: environmental claims are specific, say what they cover and are backed by evidence. Where the law covers it, use and cite DP-LEGAL-11.

**Code patterns to flag**:
- Generic badge ("Eco-friendly", "Green", "Sustainable") with no specific, substantiated claim
- Product called carbon or climate neutral because of offsets (banned in the EU; needs reliable evidence in the US)

**Correct pattern**: "Bottle made of 80% recycled plastic" with a link to the evidence, instead of "Eco-friendly bottle".

**Quick-fix hint**: sustainability badges / copy — look for the evidence behind each claim.

---

### DP-PR-02: AI-washing in feature copy

**Severity**: MAJOR
**Rationale**: Marketing features as "AI-powered" / "ML-driven" / "Smart" when the underlying implementation is heuristic / rules-based / lookup-table — misrepresents capability.
**Source**: FTC order against accessiBe (unproven claims about an AI tool) — https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million

**The rule**: AI / ML claims accurately describe the underlying technology; "smart"-prefix features document what makes them smart.

**Code patterns to flag**:
- Feature labeled "AI" backed by `if/else` heuristics
- "Powered by AI" badge on rule-engine outputs

**Correct pattern**: technology claims match implementation; "AI" reserved for ML-backed features.

**Quick-fix hint**: AI / ML / Smart-prefix feature copy — trace implementation.

---

### DP-PR-03: Diversity / inclusion claims without practice (see DP-PR-08)

Same rule as [DP-PR-08](pr-washing.md); use and cite that one.

---

### DP-PR-04: Fake "we listen to feedback" UX

**Severity**: MINOR
**Rationale**: People take the time to write, and nobody gets the text.
**Source**: NN/g on asking for feedback: explain briefly how it will be used — https://www.nngroup.com/articles/user-feedback/

**The rule**: a feedback form says how the feedback is used and promises only what happens with it.

**Code patterns to flag**:
- Feedback form that drops the text, or sends it to a closed channel or inbox

**Correct pattern**: "We use your answers to improve this page. We cannot reply to each one."

**Quick-fix hint**: feedback form — trace backend destination.

---

### DP-PR-05: Charity / donation washing

**Severity**: MAJOR
**Rationale**: "We donate X% to charity" claims without breakdown; donations gated behind opaque conditions; round-up donations rounded into company profits.
**Source**: FTC truth-in-advertising — https://www.ftc.gov/business-guidance/advertising-marketing

**The rule**: charity claims tied to verifiable donation receipts; rounding logic is transparent; recipient charities are named.

**Code patterns to flag**:
- Checkout "Round up for charity" without recipient charity name visible
- "X% goes to good causes" without itemized breakdown

**Correct pattern**: named recipient, percentage breakdown, annual transparency report linked.

**Quick-fix hint**: charity / donation features — verify transparency.

---

### DP-PR-06: Misleading user-count / scale claims

**Severity**: MAJOR
**Rationale**: "Trusted by 1,000+ companies" with cherry-picked examples or "Used in 195 countries" backed by `localStorage` analytics from one-off visitors.
**Source**: FTC Endorsements — https://www.ftc.gov/business-guidance/advertising-marketing/endorsements-influencers-reviews

**The rule**: scale claims tied to active-user / active-customer thresholds clearly defined; not aggregate-visitor metrics.

**Code patterns to flag**:
- "Trusted by N companies" derived from registered-domain count rather than active-customer count
- Country count from analytics IP-geolocation including bots

**Correct pattern**: scale-claim metric defined clearly (e.g., "1,000+ paying customers"); methodology in a linked page.

**Quick-fix hint**: scale-claim copy — trace metric source + definition.

---

### DP-PR-07: Survey-bias reporting

**Severity**: MINOR
**Rationale**: "85% of users prefer our product!" based on a survey of opt-in users who already prefer the product — selection bias.
**Source**: FTC truth-in-advertising — https://www.ftc.gov/business-guidance/advertising-marketing

**The rule**: survey statistics tied to methodology disclosure (sample size, sampling method, response rate).

**Code patterns to flag**:
- "N% satisfaction" badge without methodology link
- Survey results from opt-in NPS without representative weighting

**Correct pattern**: stats tied to representative methodology; disclosed at the same level as the claim.

**Quick-fix hint**: marketing-stat badges — verify methodology link.

---

### DP-PR-08: Award or certificate badges that do not say who gave them

**Severity**: MINOR
**Rationale**: Nobody can check "Best of 2024" or "Certified fair employer" without a name behind it.
**Source**: NN/g on trust: links to outside sources show that you are transparent — https://www.nngroup.com/articles/trustworthy-design/

**The rule**: a badge says who gave the award or certificate, and links to them if possible. A press logo without a link, a Pride logo or "We celebrate diversity" is not a finding by itself.

**Code patterns to flag**:
- "Best of 2024" or "Certified fair employer" badge with neither a name nor a link

**Correct pattern**: a badge "Best of 2024, Example Magazine" that links to the list of winners.

**Quick-fix hint**: badge strips — look for the name of who gave each one.
