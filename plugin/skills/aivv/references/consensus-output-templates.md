# Showing Several Reviewers

This adds to [Show the Result](native-solo.md#7-show-the-result) what two or more
reviewers need.

Begin with who reviewed and how much they have in common:

```text
Reviewed by 4 separate reviewers (2 general, 2 sec). 5 problems: 1 MAJOR, 4 MINOR.
2 of them were reported by more than one reviewer.
```

Then name every reviewer that gave no usable answer.

Show one list for all, worst first. Add to each finding who reported it, from
`reported_by`:

```text
MAJOR  src/login.js:42  The counter is never reset. (general-1, sec-2)
```

- If they rated it differently, say so, such as `MAJOR (sec-2), MINOR (general-1)`. The
  saved finding has the higher one.
- If one reviewer calls something a problem and another calls the same thing sound, show
  both with their reasons under `The reviewers disagree`. Do not pick a winner.
- Say per lens what was checked and what was not.

What agreement means:

- Write `reported by 2 of 4 reviewers`, never "verified" or "confirmed". Only a check
  can confirm a problem, such as a test, a run or the text of a rule.
- Reviewers that run on the same model tend to make the same mistakes. Their agreement
  counts less than good evidence. Agreement between models of different companies counts
  a little more.
- A finding of a single reviewer is not weaker for that. With several lenses it is
  normal, because each looks for something else.
- If nobody found a problem, that does not prove that there is none.
