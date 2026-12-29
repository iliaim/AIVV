# When to Ask About the Scope

`prepare` builds the announcement: what is reviewed, what is left out, who reviews and how.
Show it before anything is sent.

## 1. Ordering And Required Proposal

- A clear request for a read-only review authorizes it. Announce the scope and the method
  and go on, without asking for approval.
- Ask when the subject is ambiguous, when you lack a permission, when the review would
  materially expand the request, or when the user wants to be asked.
- The user wants to be asked with `--ask-scope`, or with `scope_confirmation_mode: "ask"`
  in a settings file. `--auto-scope` turns that off for one review.
- If that file says `"_provenance": "wizard"` or `"default"`, `ask` counts as `announce`:
  an older AIVV wrote it, not the user.
- Never broaden the scope silently. Choosing a lens never adds material.

## 2. How to Ask

Write the open question and the real choices into the chat, then ask one short question
with those choices and room for another answer. Use the question tool of the host if there
is one. For how it shows text, see
[Codex](../../../.aivv/platform-adapters/codex.md#questions) or your
host's adapter page. Unless you know better, use plain lines and no tables.

- Offer only subjects that you can see in the conversation or the files. Do not make up
  topics or numbers. If there is nothing to review, ask what to review.
- A project without Git or without changes can be reviewed. Use the conversation and the
  documents, and say what is missing.
- Have at most one active proposal and one unanswered question. A change of scope,
  reviewers, lens or depth makes a new proposal: change the request, run `prepare` again
  with a new name for the prepared file, and show the new announcement. An answer to an
  older one no longer counts.
- An answer belongs only to the question it was given to, and so to one `proposal_id`. If
  you cannot tell which one that is, it is not an answer.

For example:

```text
Review scope
• Goal: can residents without a computer attend both sessions?
• Material: workshop-plan.md and what this chat says about access
• Left out: registration, staffing
• By: 1 separate reviewer, general lens, normal depth

Start this review, change it, or cancel?
```

## 3. Without an Answer

If a necessary question stays open, or the user wants to be asked and cannot be, stop:
send nothing, save nothing and start no fix. A missing answer never permits more than the
request did.

Cancelling is terminal for this run. After the user cancels, ignore a stale answer to the
old question; only a new `/aivv` starts a new review.

## 4. In the Record

`stage` records an announced review by itself. If the user answered a question, say so in
`review_scope` of the request:

```json
{ "scope_confirmation": { "mode": "ask", "was_trivial": false, "classification_reason": "multiple-subjects", "user_choice": "Only the login limit" } }
```

`classification_reason` is `explicit-file`, `explicit-idea`, `single-topic-session`,
`multi-topic-session`, `multiple-subjects` or `empty-context`. Put what the user left out
into `dropped_scope`.
