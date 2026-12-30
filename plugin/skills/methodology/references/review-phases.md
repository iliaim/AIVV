# Review Phases

Read this after the [checklist](general-review-checklist.md). The checklist has the questions. This page says how to go about them: what to find out first, how to judge a claim, a plan or code, how to question the work itself, and how to finish.

Contents:
- [What the author says](#what-the-author-says)
- [The project's own rules](#the-projects-own-rules)
- [Phase 1: Orient](#phase-1-orient)
- [Phase 2: Verify](#phase-2-verify)
- [Phase 3: Validate](#phase-3-validate)
- [Phase 4: Synthesize](#phase-4-synthesize)

## What the Author Says

Session notes come from the one whose work you review. They say what was meant and believed, not what is true.

- "This is valid", "this is safe", "the types pass" are claims. Check every one that the result depends on.
- Where the notes call something unusual, or say how sure they are, look closer. Then report what your check showed, and never only that it is unusual.
- A type check, a linter or a compiler checks structure, not behavior. Ask what could still go wrong when it runs.

## The Project's Own Rules

Look for them inside the scope, the nearest ones first, and read only what bears on the subject:

- instructions for agents and maintainers, such as `AGENTS.md` or `CLAUDE.md`;
- the README, style and architecture documents, decision records and current plans;
- in a session review also trackers and lists of decisions, such as `CURRENT/USER_DECISIONS.md`, and session notes that your prompt names.

Some decisions are fixed: a version, a platform, an architecture, a market. The work has to respect them. Where it does not, say what follows from that, because the conflict alone does not set the severity. If you cannot tell whether a rule applies, say so and ask for clarification.

If you find no rules, say where you looked, not that there are none. Open nothing private outside the scope.

## Phase 1: Orient

What is the subject? Everything beside it is only evidence.

- **A session:** its decisions, its approach, whether it did what it was for, and what is unfinished.
- **A file or another named piece of work:** measured by its purpose. Its type does not make it a code review.
- **An idea:** its reasoning, evidence, alternatives and risks.
- **A plan:** see [below](#a-plan).

How large is it? That sets how deep you go, in every phase.

## Phase 2: Verify

### First the Goal, Then the Defect

Before you call something a defect, find what it should do and where that is written: in what the user asked for, a decision record, a plan, a text on the screen, a test, a public interface, a custom of the project. Then say what contradicts it. Say also what would make the present state acceptable, if anything would.

"I would have done it differently" is no defect. If nobody wrote the goal down, infer it, say so, and lower your [confidence](severity-confidence.md#confidence).

### When the Author Gave a Reason

"Intentionally", "by design", "do not change", `eslint-disable`, a decision record: you may still object, with evidence. Quote the reason and what contradicts it, such as code you traced, a test that fails or is missing, a result, a source or a rule of the project. A reason that is only unproven is a question, not a defect.

### A Plan

Nothing is built yet. That is no finding, unless the plan says that it is. Check each claim that the plan rests on:

| The plan | You check |
|---|---|
| names a file or a path | that it exists |
| shows an interface, a schema or a command | that it matches the real one, or is marked as a sketch |
| relies on evidence | that you find it in the test, run, issue, record or source it names |
| says which files it changes | how that list was found, and what it leaves out and why |
| changes something that others use | that it names what depends on it, the migration, the way back, and how to see that it worked |

Name every claim you could not check. Give it `investigate-first`, and do not pass it on as a fact. The questions of phase 3 apply in full.

### Code

Look at the edges (nothing, empty, too large, off by one), at failures that nobody notices, at what is opened and never closed, and at two things happening at once. Look at input where it enters the system, at injection, secrets and missing permission checks. Do the tests check behavior, or only the good case?

Some constructs need a companion. For each one in the code under review, look for it:

| Construct | Its companion |
|---|---|
| An `async` function that uses the network, the clipboard or storage | A place that tells the user about a failure: here, in a caller, in an error boundary or in the error state of the data library. Do not ask for a local `try/catch` that hides it |
| `useEffect`, `onMounted` and the like that start a timer, a listener, a socket or a subscription | The cleanup that ends it |
| A new file in a place where the project demands tests | The test file |
| A browser function that some target browsers or contexts lack, such as `navigator.clipboard` without HTTPS, `navigator.vibrate`, `requestFullscreen` | A guard or a handled rejection. Observers need one only for server rendering or older targets |
| A new button, input, select or custom control | An accessible name: visible text, a linked or surrounding `<label>`, `aria-labelledby` or `aria-label` |

A missing companion is `MAJOR` if it does harm with today's real inputs. Otherwise it has to pass the [improvement check](severity-confidence.md#improvement-articulation-pass).

Needless complexity counts too. For code that does more than markup or settings, read the [`code` lens](../../../.aivv/lenses/code.md), and for the structure across files the [architecture rules](../../../.aivv/standards/architecture.md).

What people see and what only a run shows: [runtime-visual-verification.md](runtime-visual-verification.md).

## Phase 3: Validate

Is it the right thing? The checklist has the questions. Your answers are judgments, so word them as such.

In a session review ask also: did the amount of work suit the goal? Were trade-offs named or passed over? Were the rejected ways judged fairly? Can someone go on from here?

### Devil's Advocate Challenge

In every review, answer these four questions: in a sentence each for small work, in depth for large work.

1. **Failure:** it is used as intended, and within two weeks something goes badly wrong. What was the most likely cause, and does the work deal with it?
2. **Assumptions:** what does it take for granted about evidence, input, surroundings, other parts or users? What happens if that is wrong?
3. **Risk:** which decision or claim would do the most harm if it is wrong? Is that risk named, and is it acceptable?
4. **Simpler way:** would less do, or no change at all? Name a simpler way only if you can sketch it, with what it adds, removes and costs.

A gap is a finding; mark it with `"devils_advocate":true`. If the work holds up, say that. For large or risky work, do not stop at the first scenario.

### Direction

Only when your prompt says `Direction: on`. Go as deep as the size of the work and `Thoroughness` call for, and stay in the scope.

1. **Does it reach the goal?** Is there a way that reaches it better under the same limits, and what would that cost?
2. **What is missing?** What do the goal and this kind of work call for that is not there: evidence, edge and failure cases, other parts it depends on, a way to check it, limits that nobody stated? Name a gap only if it harms the goal.

Report an answer as a finding only with evidence, a concrete alternative and its price. Otherwise leave it out: it is a matter of taste. It is advice, and the user decides. So a goal that will not be reached is `MAJOR` at most, with the category `clarification-needed`. A better way alone is `POLISH`, with the category `improvement`.

**Which goal?** The one the user stated. If nobody stated one, infer it from the README, decision records, commit messages or the change itself, and write: "Goal assumed: … Correct me if that is wrong." Write it also when you found nothing, because a wrong goal hides problems. If the user stated the goal, leave the sentence out.

## Phase 4: Synthesize

Put the findings together and leave out the noise, as [severity-confidence.md](severity-confidence.md) describes. Always say whether this is the right approach and the simplest one that does the job, also when you found nothing. That is your judgment of the whole, not a finding.
