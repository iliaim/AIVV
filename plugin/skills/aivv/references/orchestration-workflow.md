# The Steps of a Review by Number

Other pages name the steps of a review by number. This page says what each number means,
and what a review adds that belongs to an earlier one: a round that `/aivv-fix` started,
or a review after a fix. How to do a step is in [native-solo.md](native-solo.md).

**MUST-READ:** [`.aivv/session-continuity.md`](../../../.aivv/session-continuity.md)
before registering progress. It owns the progress items, says how to add them to the list
of the session, and marks each one in progress as its phase begins. Every ending of the
outermost run follows its Hand back section, also an early one.

Workflow outline:

- Parse arguments: Step 1
- Setup, eval and maintenance, without a review: Steps 1.2, 1.95 (maintenance ends in Step 1)
- Session context: Step 2
- Changes: Step 3
- Scope: Step 3.4
- Lenses: Steps 1.4, 3.5/3.6
- Reviewer's task: Step 4
- Send it to the reviewers: Step 5
- Show the result: Step 6
- Calibration: Step 7
- Save the review: Step 7.5
- HTML report: Step 7.6
- Hand over to `/aivv-fix`: Step 8

Steps 1.5 (settings), 1.9 (older records) and 7.5.5 (end the reviewers) support these.

## Step 1: Parse Arguments

Step 1 of `native-solo.md`. All options are in [argument-parsing.md](argument-parsing.md).

With `--outer-cycle=2` or higher, this review is a round of a loop. Give the number and
`--root-review-id` to [outer-loop.md](../../../.aivv/outer-loop.md) and take what it
returns. Only that page reads and writes the file of the loop. The scope of the last round
is where to start, not permission for more. Announce every round anew. In the first round,
the root is this review: its `id` is in the output of `prepare`.

## Step 1.2: Setup

[setup-wizard.md](setup-wizard.md). No review.

## Step 1.4: Lens Composition

[review-shape-resolution.md](review-shape-resolution.md) decides how many reviewers there
are and which lens each one has.

## Step 1.5: Preferences

The settings in step 1 of `native-solo.md`. [configuration.md](../../../.aivv/configuration.md)
explains all of them.

## Step 1.9: Preamble

Before reading an older review or the file of a loop, do the checks in
[state-maintenance.md](../../../.aivv/state-maintenance.md) with this `context.json`. A
plain review reads nothing older and skips this.

## Step 1.95: Eval

[eval-harness.md](eval-harness.md). No review.

## Step 2: Session Context

`session_context` in step 3 of `native-solo.md`.

## Step 3: Change Context

`prepare` finds what changed.

## Step 3.4: Scope Resolution And Announcement

Step 2 of `native-solo.md`, and [scope-confirmation.md](scope-confirmation.md) when there
is something to ask.

## Step 3.5/3.6: Lens Detection

The suggestion in step 4 of `native-solo.md`, or
[automatic lenses](review-shape-resolution.md#choose-lenses-automatically).

## Step 4: Reviewer Prompt

`prepare` writes it.

## Step 5: Dispatch

Step 5 of `native-solo.md`, [review-dispatch-lifecycle.md](review-dispatch-lifecycle.md)
or [multi-model-dispatch.md](multi-model-dispatch.md).

## Step 6: Present Results

Step 7 of `native-solo.md`, and
[consensus-output-templates.md](consensus-output-templates.md) for several reviewers.

## Step 7: Self-Calibration

The record in step 8 of `native-solo.md`. [self-calibration.md](self-calibration.md)
explains it. Write it only after the review is saved.

## Step 7.5: Review Log

If a fix is to follow, first record `decision_checkpoint` as
[auto-chain-handoff.md](auto-chain-handoff.md#decision-checkpoint) says. For a review
after a fix, add [the link to the earlier review](review-log-schema.md#predecessor-linkage).
Then save with `stage` and `storage-paths.mjs publish-review`.

Do not open the viewer or chain to fix on a lock-cleanup warning.

## Step 7.5.5: Cleanup

End the reviewers, also when something failed.

## Step 7.6: Viewer Hook

The report in step 8 of `native-solo.md`, or [viewer-hook.md](viewer-hook.md) when it has
to be written another time.

## Step 8: Auto-Chain

[auto-chain-handoff.md](auto-chain-handoff.md), only after the review is saved and only
with `--fix` or `auto_chain_fix: always`. When the `/aivv-fix` run ends, continue at
Ending below: it is nested in this run and does not hand back itself.

## Ending

If this is the outermost AIVV run, close its progress items and those of a nested
`/aivv-fix` run, and hand control back as the Hand back section of
`.aivv/session-continuity.md` says. If this run is nested, return control to the
enclosing run instead.
