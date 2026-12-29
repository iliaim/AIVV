# Dark Patterns — Pricing manipulation (DP-PRICE-01..12)

Part of [.aivv/standards/dark-patterns/](README.md).

**i18n composition note:** The DP-PRICE-* manipulation patterns compose with **I18N-FMT-03** (`i18n/formatters.md`, currency formatting) on the currency-display surface. I18N-FMT-03 enforces the locale-aware + currency-code-explicit formatting baseline (no hardcoded `$` prefix, no assumed-USD display, no symbol-placement-locked-to-US-English); the DP-PRICE-* rules then cover manipulation-axis defects on top of that correctness baseline (drip pricing, fake anchors, hidden fees, etc.). The two layers compose: getting `Intl.NumberFormat` currency formatting correct is the i18n baseline; DP-PRICE-* findings address manipulative patterns regardless of locale-correctness.

### DP-PRICE-01: Drip pricing — surcharges revealed only at checkout

**Severity**: MAJOR
**Rationale**: Adding mandatory fees (service charge, handling, processing) only on the final checkout screen — after the user has invested time entering data — is the canonical drip-pricing dark pattern. FTC has cited this in enforcement actions.
**Source**: deceptive.design "Hidden costs" — https://www.deceptive.design/types; shipping: 16 CFR Part 464 — https://www.ecfr.gov/current/title-16/part-464, Directive 2005/29/EC, Article 7(4)(c) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32005L0029, UK Digital Markets, Competition and Consumers Act 2024, section 230 — https://www.legislation.gov.uk/ukpga/2024/13/section/230

**The rule**: mandatory fees are in the headline price from the first step. Taxes follow local law: included for consumers in the EU and UK, normally added at checkout in the US. Shipping may be listed separately if people see it before they order. In the EU, the offer also states it or, if it cannot be known yet, says that it may be added. In the UK, shipping that people cannot avoid is part of the price; if it cannot be known yet, the offer says how it is calculated. Defer-to DP-LEGAL-03 for the compliance variant.

**Code patterns to flag**:
- `<Price>${baseAmount}</Price>` with mandatory `serviceFee` / `bookingFee` added only in `<Checkout>`
- Cart total showing `${subtotal}` but `${total}` (with hidden fees) only revealed after "Continue to checkout"

**Correct pattern**: show "${total} (incl. fees)" at every step where price is shown; itemize fees in a tooltip / expandable section.

**Quick-fix hint**: search for `fee`/`surcharge`/`processing` variables added late in checkout flow.

---

### DP-PRICE-02: Hidden mandatory fees

**Severity**: MAJOR
**Rationale**: Fees presented as "optional" but actually required to complete the purchase (e.g., a pre-checked "expedited processing" that cannot be unchecked without abandoning the flow).
**Source**: FTC Online Advertising guidance — https://www.ftc.gov/business-guidance/advertising-marketing/online-advertising-marketing

**The rule**: any fee the user must pay to complete the primary action is mandatory and must be shown as mandatory (not styled as optional).

**Code patterns to flag**:
- `<Checkbox checked disabled>` for a fee marked "Expedited handling"
- Fee toggle that re-checks itself on submit
- Conditional UI where unchecking blocks the submit button

**Correct pattern**: if the fee is required, show it as a mandatory line item; if optional, allow uncheck without blocking purchase.

**Quick-fix hint**: every `disabled` checkbox with a price implication.

---

### DP-PRICE-03: Fake "compare" / strike-through pricing

**Severity**: MAJOR
**Rationale**: Showing `~~$199~~ $99` (50% off!) when the product was never sold at $199 misrepresents the discount and violates FTC truth-in-advertising guidance.
**Source**: 16 CFR 233.1 and 233.3 — https://www.ecfr.gov/current/title-16/part-233; Directive 98/6/EC, Article 6a — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32019L2161

**The rule**: a strike-through "was $X" price is a real earlier price. Fictitious anchor prices are deceptive. Defer-to DP-LEGAL-03 for the compliance variant.

**Code patterns to flag**:
- `<s>${msrp}</s> ${price}` where `msrp` is calculated from the sale price (`price * 2`) instead of coming from price history or a real list price
- "Was $X" labels with no `priceHistory` data source
- Permanent "limited-time discount" badges

**Correct pattern**: EU: the lowest price of the last 30 days before the reduction. US: a genuine former price, or a list price at which substantial sales are made. Without such a price, no strike-through.

**Quick-fix hint**: any hardcoded "compare at" / `msrp` constant unconnected to actual price-history.

---

### DP-PRICE-04: Anchor-pricing manipulation in tiered plans

**Severity**: MINOR
**Rationale**: Adding an artificially expensive "Enterprise" tier (with no real customers) solely to make the "Pro" tier look like a bargain — the decoy-effect dark pattern.
**Source**: Huber, Payne and Puto (1982), "Adding Asymmetrically Dominated Alternatives", Journal of Consumer Research 9 — https://doi.org/10.1086/208899

**The rule**: pricing-page tiers reflect actual purchasable plans, not decoys engineered to anchor perception of mid-tier value.

**Code patterns to flag**:
- Hardcoded "Most popular!" badge on the middle tier with no analytics-driven evidence
- Top tier feature list copied from mid-tier with one trivial addition

**Correct pattern**: each tier can be bought or requested ("Contact sales" is fine); "popular" badges driven by actual usage data.

**Quick-fix hint**: pricing-page component — verify that the top tier differs in substance and that the "popular" badge is data-driven.

---

### DP-PRICE-05: Per-unit price obfuscation

**Severity**: MAJOR where EU or UK law requires a unit price; MINOR elsewhere
**Rationale**: "20 items for $24.99" without a price per unit makes offers hard to compare. EU and UK law requires a unit price for many goods sold by weight, volume, length or number; each country has its own exemptions.
**Source**: Directive 98/6/EC, Articles 2 to 5 — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:31998L0006; UK Price Marking Order 2004, article 5 — https://www.legislation.gov.uk/uksi/2004/102/article/5

**The rule**: product listings with quantity / volume show a per-unit equivalent (per kg, per litre, per item) that is clearly legible and easy to match with the price.

**Code patterns to flag**:
- `<Price>${bundlePrice}</Price>` without `<UnitPrice>` for multi-pack / weight-based products
- Quantity discount tables without per-unit columns

**Correct pattern**: `<Price>${bundlePrice} (${unitPrice}/${unit})</Price>`.

**Quick-fix hint**: any bundle / pack / weight-based product card without per-unit display.

---

### DP-PRICE-06: Currency / unit switching mid-flow

**Severity**: MAJOR
**Rationale**: Switching display currency or units between product page and checkout (e.g., USD on product page → EUR at checkout without conversion rate disclosure) confuses users about final price.
**Source**: deceptive.design "Sneaking" — https://www.deceptive.design/types

**The rule**: currency / units stay consistent across the full purchase flow OR conversion is explicit with rate disclosed.

**Code patterns to flag**:
- Locale.currency derived differently in `<ProductPage>` vs `<Checkout>`
- Currency selector that resets to default on next page load

**Correct pattern**: single source of truth for currency; conversion at one explicit step with rate visible.

**Quick-fix hint**: trace currency state through product → cart → checkout components.

---

### DP-PRICE-07: Tax-inclusive vs tax-exclusive inconsistency

**Severity**: MAJOR
**Rationale**: Showing tax-exclusive prices in some flows and tax-inclusive in others (or hiding tax until the final screen in markets where inclusive display is standard / required, e.g., EU/UK).
**Source**: Directive 2011/83/EU, Article 6(1)(e) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32011L0083; Directive 98/6/EC, Articles 2(a) and 3(1) — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:31998L0006

**The rule**: tax-inclusive display in jurisdictions that require it (EU/UK consumer markets); tax-exclusive only where legally permitted and clearly labeled.

**Code patterns to flag**:
- Region-detection that doesn't switch tax-display mode
- Tax line introduced only at the payment step in EU contexts
- Hardcoded "+ tax" suffix in jurisdictions requiring tax-inclusive display

**Correct pattern**: tax-display mode driven by user's detected/selected market; consistent across the flow.

**Quick-fix hint**: tax-display logic in cart vs product vs checkout — should derive from one config.

---

### DP-PRICE-08: Trial-to-paid price obscured

**Severity**: MAJOR
**Rationale**: "Start 30-day free trial" without prominently disclosing the post-trial recurring price is a classic pricing dark pattern. ROSCA requires clear disclosure of material terms before charging.
**Source**: ROSCA, 15 U.S.C. §§8401-8405 — https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act

**The rule**: trial CTAs disclose the post-trial price (amount + cadence) at the same visual prominence as the trial offer. Defer-to DP-LEGAL-04 for the compliance variant.

**Code patterns to flag**:
- `<Button>Start free trial</Button>` without nearby "${monthlyPrice}/month after trial" copy
- Trial-price prominent; post-trial price in fine print only

**Correct pattern**: `<Button>Start trial ($X/month after 30 days)</Button>` OR adjacent disclosure at equal visual weight.

**Quick-fix hint**: trial CTA components — verify post-trial price visible.

---

### DP-PRICE-09: Renewal price hike without notice

**Severity**: MAJOR
**Rationale**: First-year promotional price ($5/mo) that auto-renews at the standard rate ($25/mo) without clear pre-renewal disclosure.
**Source**: ROSCA, 15 U.S.C. §8403 — https://www.law.cornell.edu/uscode/text/15/8403

**The rule**: any auto-renewal at a price different from the original purchase must disclose the renewal price + cadence at point of sale.

**Code patterns to flag**:
- `promoPrice` and `renewalPrice` as separate fields; renewal field not surfaced in checkout copy
- Subscription confirmation email omits renewal-price disclosure

**Correct pattern**: "Renews at ${renewalPrice}/month on ${renewalDate}" surfaced in checkout AND confirmation.

**Quick-fix hint**: subscription confirmation flow — verify renewal-price disclosure.

---

### DP-PRICE-10: Free / freemium with credit-card-required

**Severity**: MAJOR
**Rationale**: "Free trial" or "Free plan" that requires credit-card entry shifts the user toward forgetting to cancel before charge — a pricing-manipulation pattern even when legally compliant.
**Source**: NN/g deceptive patterns — https://www.nngroup.com/articles/deceptive-patterns/

**The rule**: "Free" tiers should not require credit card unless the post-free flow involves actual charging — and the future-charge should be prominent.

**Code patterns to flag**:
- `<TrialSignup>` with mandatory `<CreditCardForm>` and no post-trial charge documented
- "Free plan" requiring payment-method on file

**Correct pattern**: free → no card; trial-to-paid → card with prominent renewal disclosure.

**Quick-fix hint**: signup flow — verify "Free" tiers don't gate on card-entry.

---

### DP-PRICE-11: Bait-and-switch pricing across devices

**Severity**: MAJOR
**Rationale**: Displaying different prices for the same SKU based on detected device, browser, or user agent — without disclosure — disadvantages users on premium devices (the canonical "iPhone-tax" dark pattern).
**Source**: FTC Online Advertising — https://www.ftc.gov/business-guidance/advertising-marketing/online-advertising-marketing

**The rule**: same-SKU price varies only on factors disclosed to the user (geo-region, currency, loyalty status) — never on device/browser as a hidden signal.

**Code patterns to flag**:
- Price-derivation logic that reads `User-Agent` / `navigator.platform`
- A/B test buckets keyed on device class without disclosure

**Correct pattern**: pricing keyed on disclosed factors only; experiments transparently labeled.

**Quick-fix hint**: pricing-API request — verify request body doesn't include device-fingerprint signals.

---

### DP-PRICE-12: Coupon-code field as friction lever

**Severity**: MINOR
**Rationale**: Empty "Have a coupon code?" field at checkout sends some users away to search for codes, increasing abandonment. Either remove or collapse-by-default.
**Source**: Baymard checkout-UX research — https://www.baymard.com/blog

**The rule**: coupon-code fields are collapsed by default (link/disclosure) rather than empty input boxes that signal "you might be missing a discount."

**Code patterns to flag**:
- `<input placeholder="Coupon code" />` always visible
- Empty coupon input as a checkout step

**Correct pattern**: `<Link onClick={expand}>Have a coupon code?</Link>` collapsing to a field only when clicked.

**Quick-fix hint**: checkout coupon component — verify collapsed-by-default.
