# Compliance — standards catalog index

Part of [.aivv/standards/](../README.md). The compliance catalog covers regulatory + legal-risk + AAA-enhancement rules grouped by topical sub-domain. Each subfile carries one `COMP-*` sub-prefix.

## Subdomains

| Subfile | Prefix | Focus |
|---|---|---|
| [`wcag-aaa.md`](wcag-aaa.md) | `COMP-WCAG-AAA-*` | WCAG 2.2 Level AAA realistic subset (NOT duplicating AAA SCs already in `accessibility/` like 2.3.3 / 2.4.12 / 2.4.13 / 3.3.9) |
| [`aria-apg-full.md`](aria-apg-full.md) | `COMP-APG-*` | ARIA APG widget patterns in full: widgets and details that `accessibility/aria/apg-widgets.md` does not cover |
| [`legal-risk.md`](legal-risk.md) | `COMP-LEGAL-*` | GDPR, CCPA, FTC, COPPA, ADA, Section 508 and EAA rules on disclosure, data rights, children's privacy and accessibility. Manipulative designs with legal risk are in `dark-patterns/legal.md` (`DP-LEGAL-*`) |

## Severity discipline

- **WCAG AAA rules** default to MINOR severity (escalate to MAJOR when project declares AAA-conformance target). Rationale: AAA conformance is opt-in beyond the regulatory AA baseline.
- **ARIA APG rules** default to MINOR severity. The APG is informative guidance with no conformance model. Raise to MAJOR only when the deviation also fails a WCAG Level A or AA criterion (usually 2.1.1 or 4.1.2) or a MUST in WAI-ARIA 1.2 or ARIA in HTML, and cite that requirement.
- **Legal-risk rules** are forced-shown regardless of `severity_threshold`. Rationale: legal-risk findings trigger L1-source forced-show per the `^(COMP-LEGAL-|A11Y-|DP-LEGAL-)` regex prefix-match documented at `skills/aivv-fix/references/polish-and-l1-source-policy.md` (canonical home of the L1-source detection logic; result rendering references this policy). The CRITICAL/DISPOSITION floor applies when Project Context makes the cited authority applicable, or when applicability is undeclared and the pattern plausibly falls inside that authority.

## Lens routing

Findings in this catalog route to the `compliance` lens. The `--full-ui-ux`, `--full-a11y`, `--full`, and `--full-with-journey` flags include it.

## Legal disclaimer

**AIVV does NOT provide legal advice.** The `legal-risk.md` rules cite enforcement actions, statutory text, and authoritative guidance from FTC / GDPR / CCPA / ADA / Section 508 / EAA sources — but applicability and exemptions are jurisdiction-specific and fact-dependent. Consult qualified counsel for compliance determinations affecting your jurisdiction, market segment, or specific product. The rules here are pattern-detection heuristics, NOT legal conclusions.
