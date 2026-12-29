# Dark Patterns — Code-reviewable Manipulative-UX Detection

Curated checklist of operationalized rules for detecting manipulative-UX patterns (dark patterns / deceptive patterns) from code alone — JSX/HTML markup, copy strings, CSS, form/modal/notification components, payment-flow code, consent UIs. Each rule names its source: the deceptive.design list of patterns, US or EU law, FTC guidance, NN/g or Baymard research, or a W3C standard.

The audience for this document is the AIVV reviewer agent applying the `visual`, `ux`, or `polish` lens (see [`.aivv/lenses/visual.md`](../../lenses/visual.md), [`.aivv/lenses/ux.md`](../../lenses/ux.md), [`.aivv/lenses/polish.md`](../../lenses/polish.md)), with the `DP-LEGAL-*` subset firing across all lenses regardless of selection (L1 source-class forced-override per [`.aivv/methodology.md`](../../methodology.md)).

**Source-class layer**: dark-patterns rules span the source-class spectrum:
- **L1 legal/safety (forced-shown; context-gated legal floor)** — the `DP-LEGAL-*` subset (see [legal.md](legal.md)). Cites FTC enforcement, EU DSA Article 25, or GDPR articles directly. Forced-shown by the L1 detection regex in [`skills/aivv-fix/references/polish-and-l1-source-policy.md`](../../../skills/aivv-fix/references/polish-and-l1-source-policy.md) "L1-source detection logic" (canonical home; result rendering references this policy) regardless of `severity_threshold`.
- **L2 cognitive-psychology (MAJOR default)** — manipulation rules grounded in research on cognitive bias / behavior. Most `DP-CONSENT-*`, `DP-SOCIAL-*`, `DP-GAME-*` rules.
- **L3 platform conventions (MAJOR / MINOR)** — patterns deceptive.design or NN/g classify by category but where legal exposure is jurisdiction-specific. Most `DP-PRICE-*`, `DP-SUB-*`, `DP-URGENCY-*`, `DP-SCARCITY-*` rules.
- **L4 aesthetic / improvement (POLISH)** — none default to POLISH; manipulative patterns produce real user harm even when not legally enforceable. Rules with marginal manipulation framing (e.g., onboarding default-state selection) route to MINOR, not POLISH.

**Scope**: code-observable patterns only. Dark-pattern concerns that require runtime confirmation (actual measured time spent in cancel flow, real countdown-timer accuracy under network variance, real consent-banner accept-rate manipulation) are out of scope; those route to `visual-verification-triggers/` and `runtime-visual.md` runtime evidence.

**Rule-ID conventions**:
- `DP-PRICE-NN` — pricing manipulation (drip pricing, hidden fees, anchor manipulation) — see [pricing.md](pricing.md)
- `DP-SUB-NN` — subscription manipulation (auto-renew, hard-to-cancel, payment-method dark patterns) — see [subscription.md](subscription.md)
- `DP-CONSENT-NN` — consent + privacy manipulation (cookie banners, GDPR violations, asymmetric opt-in/opt-out) — see [consent-privacy.md](consent-privacy.md)
- `DP-URGENCY-NN` — urgency manipulation (countdown timers, fake deadlines) — see [urgency-scarcity.md](urgency-scarcity.md)
- `DP-SCARCITY-NN` — scarcity manipulation (fake "only X left", "viewing now" counters) — see [urgency-scarcity.md](urgency-scarcity.md)
- `DP-SOCIAL-NN` — social-proof manipulation (fake reviews, manipulated testimonials) — see [social-proof.md](social-proof.md)
- `DP-GAME-NN` — gamification / dark-engagement patterns — see [gamification.md](gamification.md)
- `DP-A11Y-NN` — accessibility-as-trap patterns (overlay widgets, false WCAG claims) — see [accessibility-trap.md](accessibility-trap.md)
- `DP-PR-NN` — dark-PR (greenwashing, AI-washing, false CSR claims in product copy) — see [pr-washing.md](pr-washing.md)
- `DP-LEGAL-NN` — legal-risk subset with FTC / EU-DSA / GDPR direct citations (forced-shown; context-gated legal floor) — see [legal.md](legal.md)

For exact rule IDs per file, run `node <plugin>/tools/standards-lookup.mjs --family dark-patterns`.

## Out-of-static-review scope

The following dark-pattern concerns require **runtime confirmation** and are NOT in scope for code-only review:

- Actual countdown-timer accuracy under network variance
- Real concurrent-viewer / activity-feed data verification
- Live A/B-test arm assignment (whether the user is in a manipulation bucket)
- Measured cancellation-flow click depth vs signup click depth
- Real-time consent-banner accept-rate measurement
- Verified-buyer-badge ground truth against orders database
- Notification-timing analysis (timezone respect, quiet-hours enforcement)
- Inventory-lock semantics behind cart timers

These route to `visual-verification-triggers/` triggers and `runtime-visual.md` runtime evidence.
