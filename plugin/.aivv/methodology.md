# How AIVV works, and how far to trust it

For people who use AIVV or decide whether to. Reviewers follow [their own instructions](../skills/methodology/SKILL.md), not this page.

- [What happens in a review](#what-happens-in-a-review)
- [How independent the reviewers are](#how-independent-the-reviewers-are)
- [What agreement means](#what-agreement-means)
- [What AIVV runs and changes](#what-aivv-runs-and-changes)
- [How a finding gets its severity](#how-a-finding-gets-its-severity)
- [Mistakes that reviewers make](#mistakes-that-reviewers-make)

## What happens in a review

1. Your agent writes a brief: what to look at, what was decided and why, and what was already checked.
2. One or more separate agents read the brief and the files, and report problems with evidence and a way to check each one.
3. A program compares each answer with the project, for example whether the cited lines exist, and saves it outside the project. Your agent shows you the result. The saved review also has the reviewer's own words.

With `--plan`, the reviewer judges whether the plan is sound: its assumptions, order, risks and simpler alternatives. That something in it is not built yet is never a finding.

## How independent the reviewers are

In engineering, independent verification means that another team checks the work, with its own people, tools and interests. AIVV cannot give you that. It does the following instead:

| AIVV | This helps because | It does not help when |
| --- | --- | --- |
| hides your conversation from the reviewer | the reviewer is not talked into conclusions that your agent already reached | the brief is wrong or one-sided, because your agent wrote it |
| lets the reviewer open the project's files | it can check what the brief claims | the files are wrong too. That includes instruction files: Claude Code gives `CLAUDE.md` to every agent, Codex `AGENTS.md`, and Antigravity `AGENTS.md` and `GEMINI.md` |
| asks what could go wrong | the reviewer looks for problems instead of confirming the work | it reports a problem that is not there |
| can use several lenses, such as `code` and `sec` | each reviewer looks for something else | nobody chose the lens that would have found the problem |
| can use several reviewers | one can see what another missed | they run on the same model and make the same mistake |
| can use other companies' models (`--multi-model`) | different models make different mistakes | the problem is in a file that was not sent to them |

A finding is a lead from an attentive colleague: check it, then act on it. A review is not an audit, and nobody has published how often AIVV is right. It does not replace tests, security testing or review by people.

## What agreement means

- **Several reviewers report the same problem.** It deserves attention first. It is not proof: reviewers on the same model share its blind spots. Agreement between models of different companies counts a little more.
- **One reviewer reports it.** That does not make it weaker. With several lenses it is normal.
- **They rate it differently.** The saved finding has the highest rating and names the lower ones.
- **They contradict each other.** You see both reasons. AIVV does not pick a winner.
- **Nobody finds a problem.** That does not prove that there is none. The review says what was checked and what was not.

Good evidence counts more than the number of reviewers. A test, a run or the text of a rule can settle a question. Agreement cannot.

## What AIVV runs and changes

A review only reads: source, settings, documents and the output of tools that you ran, such as test logs, profiles or scan results. A reviewer may also search the web to check a fact. If a question can only be answered by running something, the review says so.

AIVV does more only in these cases:

| You use | What then happens |
| --- | --- |
| `/aivv-fix` | It changes files of the project and runs its tests. |
| `--runtime` | It writes browser tests for Playwright into `.aivv/runtime-probes/`. You complete them and run them. |
| `--multi-model` | It sends the material to other companies, with their programs or your API keys. It asks first. |
| GitHub issues | It creates or updates an issue in the repository that you name. |
| `/aivv-view --inbox` | It opens a page on your own computer where you choose what to fix. |

No step of AIVV deploys, installs packages, changes a database, submits a form or sends a message, apart from the GitHub issues above. Your own tests, which a fix runs, may do such things.

Reviewers are told to change nothing. In Claude Code, a guard also limits the commands that they can run. On other [hosts](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#host-support), only their instructions do. AIVV tells you if files changed during the review.

## How a finding gets its severity

**CRITICAL**, **MAJOR** and **MINOR** say how much harm a problem can do. **POLISH** is an improvement, not a problem. [Severity and confidence](../skills/methodology/references/severity-confidence.md) has the exact meaning of each level, and of confidence, which says how sure the reviewer is.

What to do about a finding is a separate answer, its next step: fix now, investigate first, document, defer with a reason, or accept. A serious problem that can hardly happen may wait, and a small one may be worth fixing at once.

### Impact × likelihood cell-map

An optional, experimental model. It applies only with `severity_model: impact_likelihood` in the [settings](configuration.md). The reviewer rates how bad the effect is and how likely it is, and this table gives the severity:

| Impact \ Likelihood | CERTAIN | PROBABLE | POSSIBLE | UNLIKELY |
|---|---|---|---|---|
| **CATASTROPHIC** | CRITICAL | CRITICAL | MAJOR | MAJOR |
| **SEVERE** | CRITICAL | MAJOR | MAJOR | MINOR |
| **MODERATE** | MAJOR | MINOR | MINOR | MINOR |
| **NEGLIGIBLE** | MINOR | MINOR | MINOR | DROP |

- The table is for defects. An improvement is POLISH and has no place in it.
- A catastrophic effect is never less than MAJOR, however unlikely. Example: a maintenance command that is used four times a year can lose data. That is CATASTROPHIC and UNLIKELY, so MAJOR.
- DROP means that it is not reported.
- Confidence does not change the severity.
- `severity_cell_map` replaces single cells, for example to make every catastrophic effect CRITICAL. The others stay as they are here.
- `project_context` says who uses the project and which laws apply. If you leave it out, the reviewer says what it assumed. That alone never makes a finding CRITICAL.

## Mistakes that reviewers make

Watch for these when you check a finding.

| Mistake | How to notice it |
| --- | --- |
| One real case is said to exist in other places, and nobody looked. | Look at one more place. Until then it is one finding about one place. |
| Something is called missing or broken, but it is there and works. | Open the file or run the check. |
| A layout breaks only with content that the project does not have. | Ask which content of today shows it. If there is none, it is not a defect. |
| The fix is right, but the explanation is wrong. | Check the cause separately from the fix. |
| Each fix is right, but together they break something. | Look at the whole change. |

A trade-off that the project made on purpose is not a defect. Only new evidence reopens it.
