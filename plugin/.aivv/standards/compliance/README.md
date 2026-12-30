# Laws and Stricter Accessibility (COMP-*)

| Rules | About |
|---|---|
| `COMP-LEGAL-` | GDPR, CCPA, FTC, COPPA, ADA, Section 508 and the European Accessibility Act: disclosure, rights over data, children, accessibility. [legal-risk.md](legal-risk.md) |
| `COMP-WCAG-AAA-` | A realistic part of WCAG 2.2 Level AAA. Some AAA criteria (2.3.3, 2.4.12, 2.4.13, 3.3.9) are in [accessibility/](../accessibility/README.md). [wcag-aaa.md](wcag-aaa.md) |
| `COMP-APG-` | Details of the ARIA patterns that [apg-widgets.md](../accessibility/aria/apg-widgets.md) leaves out. [aria-apg-full.md](aria-apg-full.md) |

Tricks that a law forbids are in [dark-patterns/legal.md](../dark-patterns/legal.md).

**This is not legal advice.** The rules quote laws, authorities and cases. Whether they apply depends on the country, the company and the facts. A finding says what to have checked, not that something is illegal.

**Severity:**

- **Laws:** findings are shown even below the `severity_threshold`. The [project context](../../../skills/methodology/references/severity-confidence.md#impact--likelihood-and-project-context) decides whether they keep their `CRITICAL`. [What counts as law](../../../skills/aivv-fix/references/polish-and-l1-source-policy.md) is defined in one place.
- **WCAG Level AAA:** `MINOR`, because laws usually ask for Level AA. `MAJOR` if the project says that it wants to reach AAA.
- **ARIA patterns:** `MINOR`. The guide gives advice and has no conformance. `MAJOR` only if the difference also breaks a WCAG criterion of Level A or AA (mostly 2.1.1 or 4.1.2) or a "MUST" in WAI-ARIA 1.2 or ARIA in HTML. Then cite that.
