# Changes That Are Not Just Code

What to plan for a document, a design decision, a rule or an improvement, and what to do when a question is
open. Read the section for the `category` of the finding before you write its exact change at Step 4.4.

## Branch B: Documentation Gap

- The text is `verbatim_doc_content`, word for word, at the place that `doc_location` names. You do not write or improve it
  yourself. If the investigator gave no text, or could not verify it, go to
  [Branch E](#branch-e-clarification-needed).
- Do not put the evidence, the ID of the finding or a note about this run into the document. `verification_evidence` stays in
  the log. Step 6 opens the source that it names.
- A new document file needs the user's yes, because the same may already stand elsewhere. A new section in an existing file does
  not.
- If you investigated yourself because there was no separate agent, show the user the text and its source before you write it.
- Record the type `documentation`.

## Branch C: Design Flaw

- **One clear change:** write it like code, with `branch` `C-fallthrough-A` and the type `code-edit`. Explain in a comment why it is
  so if the code does not show it.
- **A decision that later work depends on**, with several real options: also write it down where the project keeps its decisions
  (ADRs). Its own instruction files (`CLAUDE.md`, `AGENTS.md`) may name the folder. Otherwise look for `docs/adr/`,
  `architecture/decisions/` or `adr/`. Copy the headings of the newest one. The number is the highest one plus 1, also if there are
  gaps. If the project has no such folder, ask the user whether to begin one. Record the type `design-adr`.

## Branch D: Process Violation

- **It happened once:** correct what it left behind, for example a box that was ticked without evidence.
- **It keeps happening, or the rule is unclear:** correct the rule where the project keeps it: `CLAUDE.md`, `AGENTS.md`,
  `.cursor/rules/`, `docs/CONTRIBUTING.md`. Change the existing rule before you add a new one. If a tool the project already has can
  enforce it, that is better than a sentence.
- Record the type `process-rule`.

## Branch E: Clarification Needed

Nothing is written. Ask the user the one question that decides it, with what you found out so far. For a document that nobody could
verify, ask for the source. For something that only a running page shows, the user can run `/aivv --runtime --emit-runtime-probes`
and bring back the result.

- **With an answer:** put it into `known` and go back to Step 3. If the cause is already certain and only the text or a choice was
  open, go to Step 4.4.
- **Without one:** the finding ends as `deferred`. The `reopen_trigger` is the answer that is missing.

## Branch F: Improvement

- The behavior stays the same. The existing tests pass without any change to them. If one would have to change, this is no
  improvement but a `code-bug` or a `design-flaw`: correct the category.
- It stays in the place that the finding names. If you see more to clean up, name it in the summary and leave it.
- A change to the structure across several files, such as other module borders or another folder layout, is only reported. Most
  `AS-*` findings are of this kind.
- Record the type `code-edit`.

A category that is not on this page is handled like code. Say so in `warnings`.
