---
name: compliance
description: Laws on privacy, advertising, children and accessibility, WCAG 2.2 Level AAA, and the ARIA patterns
detect_paths: "**/*consent*, **/*cookie*, **/*gdpr*, **/*ccpa*, **/*privacy*, **/*terms*, **/*tracking*, **/*analytics*, **/*.tsx, **/*.jsx, **/*.vue, **/*.svelte, **/*.html"
high_risk_paths: "**/*consent*, **/*gdpr*, **/*ccpa*, **/*privacy*, **/*cookie*, **/*terms*, **/*pii*, **/*personal*, **/*tracking*, **/*dsar*, **/*data-deletion*"
---

> **This is not legal advice.** You point out code that resembles known violations. Whether a law applies to this project, whether an exception helps, and what would satisfy the law is for a lawyer to say.

## Focus

### Laws

The rules COMP-LEGAL-* are in [legal-risk.md](../standards/compliance/legal-risk.md), and the tricks that a law forbids in [dark-patterns/legal.md](../standards/dark-patterns/legal.md) (DP-LEGAL-*). Look for:

- data collected without saying who gets it, why and for how long (COMP-LEGAL-01, GDPR Article 13)
- a consent banner that has optional purposes ticked, or a page that sets cookies for tracking before anyone agreed
- an account that can be deleted only by phone or post (COMP-LEGAL-02, GDPR Article 17), or an export that is no machine-readable file (COMP-LEGAL-08, GDPR Article 20)
- no way to object to the sale or sharing of data (COMP-LEGAL-03, CCPA)
- an affiliate link (such as `?tag=`), sponsored text or paid praise without a plain notice next to it (COMP-LEGAL-04, FTC)
- a service for children, or a question for the age that suggests the right answer or sends children away from a service made for them (COMP-LEGAL-05, COPPA and others)
- a subscription that is much harder to end than to start (DP-LEGAL-01 for the US, DP-LEGAL-14 for the EU and the UK)
- missing access for people with a disability where a law asks for it: COMP-LEGAL-06 (ADA Title III), -07 (Section 508, US federal agencies) and -09 (European Accessibility Act, for example a shop in the EU; very small service providers are exempt). Name the WCAG criterion that fails.

Each rule says whom the law covers. The code often cannot show that: the size of the company, its business, the reason for using data. Then report it as a question, with the category `clarification-needed`. In every case say whether the law applies, does not apply, or cannot be told from what the project declares, and keep the rule's "Consult counsel" note. The [project context](../../skills/methodology/references/severity-confidence.md#impact--likelihood-and-project-context) decides whether a legal finding keeps its `CRITICAL`.

If the project falls under rules that are not here, such as HIPAA, PCI DSS, SOC 2, ISO 27001 or those of banks and hospitals, name them among what you could not check and recommend a specialist.

### WCAG Level AAA

`visual` covers Level A and AA. [wcag-aaa.md](../standards/compliance/wcag-aaa.md) has the AAA criteria that the code can show, COMP-WCAG-AAA-01 to -15: contrast 7:1, how blocks of text look, images of text, everything by keyboard, no time limits, nothing that flashes more than three times a second, the purpose of components, data kept after a new sign-in, where one is, links that speak for themselves, no change without a request, errors prevented in every form, help, headings, and a notice about time limits.

A finding is `MINOR`, or `MAJOR` if the project has promised AAA in a contract or a statement.

### ARIA patterns

[aria-apg-full.md](../standards/compliance/aria-apg-full.md) describes how custom controls behave, COMP-APG-01 to -15: carousel, checkbox with three states, combobox, feed, grid, number field, date picker, slider with several thumbs, tree grid, meter, splitter, tabs, listbox, where the focus starts in a dialog, and sortable tables. Use it when the project names the ARIA Authoring Practices Guide (APG) as its goal, or when the change builds such a control itself.

The guide is advice, not a standard. So a finding is `MINOR`, and `MAJOR` only if it also breaks a WCAG criterion of Level A or AA (mostly 2.1.1 or 4.1.2) or a MUST in WAI-ARIA 1.2 or ARIA in HTML. Cite that one.

## Severity anchors

These levels are for accessibility. They do not fit findings about privacy, advertising or children: for those see "Laws" above. If your prompt has results of axe-core from a run, RTV-AXE-02 in [runtime-visual.md](../standards/runtime-visual.md) gives the severity.

With the severity model `impact_likelihood`, use these levels. Otherwise they only help you to judge.

**`impact_tier`**

- `CATASTROPHIC`: people with a disability cannot do something about law, money, health, safety or their account, and there is no other way.
- `SEVERE`: a main task or an important control does not work, or hardly, with a keyboard or a screen reader.
- `MODERATE`: it takes longer or confuses, but it works.
- `NEGLIGIBLE`: a deviation without an effect, or one from AAA or the APG that the project never promised.

**`likelihood`**

- `CERTAIN`: on every page or on the main way.
- `PROBABLE`: in ordinary use of a common part.
- `POSSIBLE`: with a rare role, after an error, at one screen size, or with one aid.
- `UNLIKELY`: code that never runs, a test, or a case that the project has ruled out.

## Standards to consult

The files named above, and [accessibility/](../standards/accessibility/README.md): A11Y-*, for WCAG Level A and AA.
