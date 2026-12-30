# Microcopy — Labels & Field Names

Part of [.aivv/standards/microcopy/](README.md) (MC-011..015).

### MC-011: Field labels are nouns describing what the field captures

**Severity**: POLISH
**Rationale**: "Enter your email" or "Type your name" adds a word to every label and says nothing new. Short names ("Email", "Full name", "Phone") are quicker to scan.
**Source**: https://design-system.service.gov.uk/components/text-input/ (labels are "short, direct and written in sentence case")

**The rule**: A field label is a short name for what the field holds, or a question when the page asks only one thing. Instructions and formats go into help text next to the field, not into the label or the placeholder (UX-002).

**Code patterns to flag**:
- `<label>Enter your email</label>`, `<label>Type your full name</label>`, `<label>Please provide a phone number</label>`
- Labels that include the format instruction inline ("Phone number (10 digits, no dashes)")

**Correct pattern**: `<label>Phone number</label>` with the help text "10 digits, no dashes".

**Quick-fix hint**: If the label starts with a verb, the verb is in the wrong place.

---

### MC-012: Mark required fields visibly; do not rely on optional-marking alone (see UX-007)

Same rule as [UX-007](../ui-ux/forms.md); use and cite that one.

---

### MC-013: Don't use placeholder text as the only label (see UX-002)

Same rule as [UX-002](../ui-ux/forms.md); use and cite that one.

---

### MC-014: Help text describes format / constraints / examples — not field purpose

**Severity**: POLISH
**Rationale**: Help text below a field is for "how to fill this in" — format examples, constraints ("8-32 characters"), examples of valid values. Repeating the label name ("Enter your email here") wastes space and adds no information.
**Source**: https://design-system.service.gov.uk/components/text-input/#hint-text

**The rule**: Help text answers "how do I fill this in correctly?" — format, validation rules, examples. It does not repeat or rephrase the label.

**Code patterns to flag**:
- `<label>Email</label><span class="help">Enter your email address</span>` (redundant)
- Help text that restates the requirement instead of showing format ("Phone is required" — that belongs in error state, not help text)

**Correct pattern**: `<label>Phone</label><span class="help">Include the country code, for example +1 212 555 0123</span>`

**Quick-fix hint**: If you remove the help text, does the user lose any *new* information? If no, delete it.

---

### MC-015: Don't capitalize random words in labels

**Severity**: POLISH
**Rationale**: "Email Address" is title case; "Email address" is sentence case. Mixed capitalization within the same form ("First name", "Last Name", "Email Address", "phone") signals careless authoring and reduces scanability.
**Source**: https://atlassian.design/foundations/content/language-and-grammar

**The rule**: Use sentence case for labels by default. Capitalize only the first word and proper nouns. Apply consistently across all labels in the form.

**Code patterns to flag**: Mixed cases within the same form's labels.

**Correct pattern**: "First name", "Last name", "Email", "Phone" (all sentence case).

**Quick-fix hint**: Sample one label. Match the rest to it.
