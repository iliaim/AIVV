# Source Grounding

Read this before a finding or a conclusion relies on a fact from outside the project. You and the agent whose work you review have learned from much the same texts. Both can be wrong about the same thing and sound sure. So look it up.

## What to Look Up

Only what a finding or an important conclusion rests on, not every sentence:

| Claim | Example | Where |
|---|---|---|
| A number as evidence | "64% better outcomes" | Web search, then the original source |
| A study or a handbook that is only named | "per the SRE handbook" | The same |
| What a library, a framework or a tool does, also by version | "`useTransition` supports X", "removed in version 14" | Its documentation: Context7 if you have it, otherwise a web search |
| A standard or a protocol | "WCAG 2.2 AA requires X" | The section of the standard |
| A known weakness | "CWE-89", "OWASP A01:2025" | The page of CWE, CVE or OWASP |

Do not search for what the project itself shows, for business rules without an outside authority, or for matters of judgment such as "readable". A citation in the work does not settle the matter. If much depends on it, open the source and check that it says this, is current and applies here.

## What the Result Means

- **The source supports the claim:** use it where you need it. A missing citation alone is no finding.
- **A current original source that applies here says the opposite:** report that with its address. Your confidence depends on how directly it answers the question.
- **You could not search:** mark the claim `[unverified — external grounding unavailable]` and name the source that someone should open. Do not accept it in silence.
- **You searched and found no authority:** mark it `[unverifiable — no authoritative source located]` and lower the confidence of what rests on it.
- **Evidence is missing:** that is a finding (`documentation-gap`) only when it weakens the conclusion, a decision, safety or the intended use.

## How to Write It Down

Every finding that rests on such a claim has `grounded_by`, a list of `{"source_type", "source_ref", "excerpt"}`. The excerpt can be left out.

| `source_type` | `source_ref` |
|---|---|
| `websearch`, `webfetch` | The address of the page |
| `context7` | The library ID with its version |
| `internal-repo` | `file:line` in the project, or the search you ran |
| `runtime` | A result that was captured before the review and named in your prompt, such as a screenshot |
| `unverified`, `unverifiable` | The source that someone should look for |
