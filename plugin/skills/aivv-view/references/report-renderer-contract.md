# Rules for Changing the Views

Read this before you change `scripts/report.jq`, `scripts/browser.jq`,
`scripts/text.jq` or `templates/`.

| Step | Does |
|---|---|
| `storage.mjs load` | reads the saved records, one line per place where they are stored |
| `loader.jq` | makes one object per review: the [`--json` output](projection-table.md) |
| `humanize.jq` | adds the [words and states](humanize.md), and the parts of a finding in their order (`card_parts`) |
| `text.jq` | the terminal: `--summary`, and the text beside the list in `--tui` |
| `report.jq` | the HTML report of one review, also for `--inbox` |
| `browser.jq` | the HTML page of all reviews |

## Data

- A view uses only the object that `loader.jq` and `humanize.jq` make. It does not read
  a record itself, because only the loader knows the older forms.
- Leave out a value that is missing, together with its label. Do not show a state that
  the records do not prove.
- Escape every value from a record where it is used: with `text` in HTML, with `clean`
  in the terminal. A record can hold text from the reviewed project.
- An error message must not quote a record, because a record can hold a secret. `jq`
  quotes values in its errors, so the scripts that make a page drop them and print their
  own message.
- A record that cannot be shown costs only its own report, not the page of all reviews.

## Pages

- A page is one file that works offline. It loads nothing: no script, style, font or
  image from another place.
- A page cannot write or send anything. Only the page that `--inbox` serves gets an
  address and a token, and it can send only the findings that the user selects.
- A review that failed, did not finish or could not be read must not look like a review
  without findings.
- Order of a report: the scope, what makes the result less reliable, the findings by
  severity, the step to hand over decisions, what the review is based on, linked records,
  and last, closed, how the review was run.
- On a wide screen the header stays in view. Put nothing into it that can grow.
- Order of a finding: what is wrong, where, why it matters, the evidence, the suggested
  fix, what was changed, who reported it, the decision.
- A page works with the keyboard, on a phone, on paper, and in light and dark mode. Text
  has a contrast of at least 4.5:1.

## Scripts

- They run with `jq` 1.6, with bash 3.2 and with the BSD tools of macOS.
- A program names a `.jq` file before the files that this file includes. In another order
  `jq` 1.8.2 crashes.
- On Windows `jq` ends its lines with CR LF. `jq -j` writes no line end, so use it to read
  a value into a variable.
- `jq` runs once for all reviews. One run per review makes the page of all reviews slow.
- They write only the file that `-o` names, a `reviews/` folder next to the page of all
  reviews, or the private report folder of the project.
