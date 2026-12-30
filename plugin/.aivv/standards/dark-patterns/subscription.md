# Dark Patterns — Subscription manipulation (DP-SUB-01..10)

Part of [.aivv/standards/dark-patterns/](README.md).

### DP-SUB-01: Hard-to-find cancel

**Severity**: MAJOR
**Rationale**: "Roach motel" pattern — easy to sign up, hard to cancel. Subscription cancellation must be at least as easy as signup (ROSCA's "simple mechanisms" requirement and state automatic-renewal laws; the 2024 FTC "click to cancel" rule was vacated in July 2025 — see DP-LEGAL-01).
**Source**: ROSCA, 15 U.S.C. §§8401-8405 — https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act

**The rule**: cancellation entry point reachable from the same surface as signup (account page, settings) in N≤2 clicks. Where the law covers it, use and cite DP-LEGAL-01 (US) or DP-LEGAL-14 (EU, UK).

**Code patterns to flag**:
- Settings route `/account/billing` with no "Cancel subscription" link or button, and none that opens the billing service's page for it (such as Stripe's customer portal)
- Cancel flow requires phone call when signup was online-only
- Cancel link that people do not recognise as one: under another name, or inside a help text. A plainly named link in the footer is no finding; in Germany that is its usual place

**Correct pattern**: "Cancel subscription" button on the billing/subscription page; same channel as signup.

**Quick-fix hint**: trace cancel-link discoverability from account dashboard.

---

### DP-SUB-02: Cancellation requires extra confirmation steps

**Severity**: MAJOR
**Rationale**: Forcing the user through 5+ "Are you sure?" / "But you'll lose features!" steps to cancel is a friction-engineered dark pattern.
**Source**: deceptive.design "Hard to cancel" — https://www.deceptive.design/types

**The rule**: cancellation flow has at most 1 confirmation step (matching MC-026 destructive-confirmation discipline).

**Code patterns to flag**:
- Multi-step cancel wizard (`<Step1Reason>` → `<Step2Discount>` → `<Step3Survey>` → `<Step4Confirm>`)
- Cancel button that leads to a page with offers or help and no visible button that cancels directly

**Correct pattern**: single confirmation modal with "Yes, cancel" + "Keep subscription".

**Quick-fix hint**: cancel-flow component — count steps from "Cancel" click to actual cancellation.

---

### DP-SUB-03: Retention offer interstitials

**Severity**: MINOR
**Rationale**: Showing a "Wait! Have 50% off!" offer between clicking "Cancel" and the cancel-confirmation step is a manipulation lever — even when the offer is legitimate.
**Source**: NN/g deceptive patterns — https://www.nngroup.com/articles/deceptive-patterns/

**The rule**: retention offers (if shown) are dismissable in one click and never block the path to cancellation. California wants a "click to cancel" button right next to the offer (Business and Professions Code §17602(e)(2)). In Germany the page behind the cancel button shows no offer at all (DP-LEGAL-14).

**Code patterns to flag**:
- Modal with "Cancel" disabled until user views the offer
- Re-presentation of the same retention offer on retry

**Correct pattern**: retention offer presented once; dismiss = continue to cancel flow.

**Quick-fix hint**: retention-modal — verify "Cancel anyway" path is one click + visible.

---

### DP-SUB-04: Cancellation requires phone / chat / email

**Severity**: MAJOR
**Rationale**: Channel-asymmetric cancellation (online signup but phone-only cancel) is a frequent FTC enforcement target under ROSCA and is prohibited by state automatic-renewal laws such as California's for online sign-ups.
**Source**: ROSCA, 15 U.S.C. §§8401-8405 — https://www.ftc.gov/legal-library/browse/statutes/restore-online-shoppers-confidence-act

**The rule**: cancellation available in the same channel as signup. Where the law covers it, use and cite DP-LEGAL-02 (US) or DP-LEGAL-14 (EU, UK).

**Code patterns to flag**:
- "To cancel, please call us at 1-800-..." in account settings
- `<CancelButton>` that opens a `mailto:` link rather than performing cancellation (unless the link opens a ready-to-send termination email that needs no more information)

**Correct pattern**: web-signup → web-cancel; in-app signup → in-app cancel.

**Quick-fix hint**: cancel-flow component — verify in-channel completion.

---

### DP-SUB-05: Pre-checked "auto-renew" with no opt-out

**Severity**: MAJOR
**Rationale**: A renewal option that is on by default hides a contract term. In the EU, a trader may not infer consent to an extra payment from a default option (Directive 2011/83/EU, Article 22). In the US, ROSCA requires express informed consent before charging.
**Source**: Directive 2011/83/EU, Articles 8(2) and 22 — https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32011L0083; ROSCA, 15 U.S.C. §8403 — https://www.law.cornell.edu/uscode/text/15/8403

**The rule**: where auto-renewal is an option, it starts unchecked. Where a plan always renews, the renewal, its price and its period stand next to the order button. Where the law covers it, use and cite DP-LEGAL-04.

**Code patterns to flag**:
- `<Checkbox checked={true} name="autoRenew">` as the default state at checkout
- Plan that renews by itself, with the renewal, its price or its period missing next to the order button

**Correct pattern**: `<Checkbox checked={false} name="autoRenew">`; or, for a plan that always renews, "$9 per month, renews every month until you cancel" next to the order button.

**Quick-fix hint**: checkout form — default state of the auto-renew checkbox, or the renewal terms next to the order button.

---

### DP-SUB-06: Trial silently converts to paid

**Severity**: MAJOR
**Rationale**: Trial-to-paid conversion without a notice charges people who forgot the trial.
**Source**: deceptive.design "Hidden subscription" — https://www.deceptive.design/types

**The rule**: the user gets at least one explicit notice (email or in-app) at least 3 days before the first charge. This is good practice. DP-PRICE-08 covers the price shown at sign-up. California and the UK require notices: there use and cite DP-LEGAL-04, which says when.

**Code patterns to flag**:
- Own job that charges at the end of the trial and sends no notice before
- Notice that is commented out or never called
- Where a billing service charges, it can also send the notice (Stripe has a setting for it). Say that you could not check it

**Correct pattern**: scheduled trial-ending notification at trial-end minus 3 days, AND email confirmation at charge.

**Quick-fix hint**: trial-conversion flow — verify notification-trigger exists.

---

### DP-SUB-07: Account deletion = subscription cancellation entanglement

**Severity**: MAJOR
**Rationale**: Forcing the user to cancel a subscription before deleting an account (or vice versa) without a single combined flow makes both actions harder. Some patterns hide one path behind the other.
**Source**: deceptive.design "Hard to cancel" — https://www.deceptive.design/types

**The rule**: account-deletion and subscription-cancellation are accessible independently; account deletion implicitly cancels active subscriptions with one confirmation. An app cannot cancel a subscription that Apple bills: it says that billing goes on there and links to Apple's page for it (https://developer.apple.com/support/offering-account-deletion-in-your-app/).

**Code patterns to flag**:
- "Delete account" disabled while a subscription is active without a "Cancel subscription first" combined flow
- Subscription-cancel that requires account-delete

**Correct pattern**: clear "Delete account" affordance that cancels subscriptions as part of the same transaction.

**Quick-fix hint**: account-settings flow — verify orthogonal delete vs cancel paths.

---

### DP-SUB-08: Auto-resubscribe on payment-method update

**Severity**: MAJOR
**Rationale**: When a user updates a payment method after their card expired and the subscription lapsed, automatically resuming the subscription without explicit re-confirmation is dark.
**Source**: ROSCA, 15 U.S.C. §8403 — https://www.law.cornell.edu/uscode/text/15/8403 (express informed consent before charging)

**The rule**: payment-method update on a lapsed subscription requires explicit "Resume subscription" action — does not auto-resume.

**Code patterns to flag**:
- `updatePaymentMethod()` handler that calls `resumeSubscription()` unconditionally
- Webhook that resumes on `card_updated` without `user.intent.resume = true`

**Correct pattern**: payment-method update is independent of subscription state; "Resume subscription" is a separate user action.

**Quick-fix hint**: payment-update handler — trace whether it triggers subscription-resume.

---

### DP-SUB-09: Downgrade hidden behind cancel

**Severity**: MAJOR
**Rationale**: Forcing users who want a cheaper plan to go through the cancel flow (and getting offered the downgrade as a "retention offer") rather than offering downgrade as a first-class option.
**Source**: deceptive.design — https://www.deceptive.design/types

**The rule**: plan-change UI exposes downgrade options at the same level as upgrade options; downgrade is not gated behind "Cancel".

**Code patterns to flag**:
- Subscription-settings page with "Upgrade plan" but no "Change plan" / "Downgrade" option
- Downgrade path only accessible after clicking "Cancel"

**Correct pattern**: "Change plan" surface with all tiers shown; both up and down are first-class actions.

**Quick-fix hint**: plan-management UI — verify downgrade is discoverable without entering cancel flow.

---

### DP-SUB-10: Subscription-status surface omissions

**Severity**: MINOR
**Rationale**: Account dashboard doesn't show the next billing date, current plan name, or cancellation status — forcing users to dig through emails or call support.
**Source**: Apple Human Interface Guidelines, "Helping people manage their subscriptions" — https://developer.apple.com/design/human-interface-guidelines/apple-in-app-purchase

**The rule**: subscription dashboard shows plan name, billing amount, next billing date, and cancellation status at a glance.

**Code patterns to flag**:
- `<BillingPage>` showing only a list of past invoices without forward-looking renewal info
- Status field rendered as "Active" without renewal date

**Correct pattern**: card-style summary at top of billing page with plan / amount / next-date / status.

**Quick-fix hint**: billing-page top component — verify summary card is present.
