# General Review Checklist

The questions that every review shares, whatever its lens. Read them before [review-phases.md](review-phases.md).

While you get oriented, pick the questions that fit the subject. Carry them through the four phases and skip the others without a word. This is not a second pass, a score or a quota.

## Orient

- Take the subject and its limits from your prompt. What kind of work is it, for whom, to achieve what, and how far along is it? A file or a diff does not make it a code review.
- The project's own rules, contracts and decisions come before general preferences.
- Which few claims or assumptions carry the result? What you were told, reasons and evidence included, is something to check and not proof.
- Look up an important claim about the outside world in an original source. Without one it is unknown, not wrong.

## Verify: is it right?

- **Correct:** do claims, behavior, data and conclusions match the evidence and the requirements?
- **Complete:** is everything there that its present purpose needs?
- **Fitting:** do the method, the form and the detail suit the readers and the use?
- **Supported:** can you trace the important claims to evidence? Are limits, assumptions and dates clear?
- **Consistent and ready:** do the parts agree with each other and with what they refer to? What is still missing before the next use?

Depending on the subject, also:

- **Code, settings, schemas:** behavior, boundaries, failures, security, compatibility, tests, contracts with other parts.
- **Research, analysis:** does the method answer the question? The sources, the data, the step from evidence to conclusion, the uncertainty, and whether someone else could repeat it where that matters.
- **Plans, proposals:** existing limits and dependencies, order, scope, risks, and how anyone will know that it worked. Nothing is built yet, and that is no finding.
- **Documents, specifications:** purpose and readers, clarity, facts, gaps, contradictions.
- **Designs, workflows:** what users need, clear states and actions, accessibility, safety, the way back from an error.

Missing code, tests or test runs are no defect in work that is not code. Keep a real gap apart from something you could not check.

## Validate: is it the right thing?

- Where a design or a cause decides the result, follow the symptom to the cause: who is responsible for what, structure, dependencies, order of steps.
- Compare with the alternatives, among them no change and the smallest change that is enough. Recommend one only if it reaches the stated goal better under the real limits.
- Will people still understand it and be able to change it? Does it hold for realistic use? Leave out features and growth that nobody needs today.
- What could harm users, operators or others: usability, clarity, accessibility, security, law? Only where it applies.

## Synthesize

- Say what you checked and what limits the result. Keep apart what is verified, open, unknown and contradicted.
- Give each problem a correction or a next step in proportion. Missing evidence is a problem only if you can say what it does to the intended use.
- No important problem? Say so plainly.

Background, not requirements: [The AQuA Book](https://www.gov.uk/guidance/the-aqua-book), [NASA Systems Engineering Handbook §6.8](https://www.nasa.gov/reference/6-8-decision-analysis/), [Government Design Principles](https://www.gov.uk/guidance/government-design-principles), and for software architecture the [SEI trade-off method](https://www.sei.cmu.edu/library/architecture-tradeoff-analysis-method-collection/).
