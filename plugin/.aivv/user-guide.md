# AIVV user guide

## Your first review

Run `/aivv` when your agent has done some work. AIVV says what it will review and starts. It asks first only if it cannot tell what you mean, for example in a new session without any work.

| To review | Run |
| --- | --- |
| The work of this session | `/aivv` |
| One file | `/aivv path/to/file` |
| A plan, before you build it | `/aivv --plan docs/plan.md` |
| An idea or a question | `/aivv "Should we use Redis here?"` |

Add `--ask-scope` if you want to approve the scope before it starts.

## Read the result

- **CRITICAL**, **MAJOR** and **MINOR** say how much harm a problem can do. **POLISH** is an improvement, not a problem.
- **Confidence** says how sure the reviewer is that the problem is real.
- Each finding has evidence and a way to check it. Check before you act: reviewers make mistakes, and two reviewers can make the same one.
- If the result begins with "This is a self-check, not an independent review", there was no separate reviewer: the agent that did the work checked itself.
- The last lines give the ID of the review and the command that opens it again.

## Fix what it found

1. See the plan. This changes nothing: `/aivv-fix --review-id=<review-id> --dry-run`
2. Fix: `/aivv-fix --review-id=<review-id>`

For a bug, it first adds a test that fails because of the bug, if the project has tests. Separate agents question the plan and check the result, except for small, simple fixes.

It asks you before it fixes something if

- it is an improvement and not a problem,
- the cause is not certain, or there are several good solutions,
- a mistake could do much harm: security, sign-in, stored data, a migration, CI or the build, a public API, or more than two files,
- the design has to change, or a new document is needed,
- a law or an accessibility criterion (WCAG Level A or AA) is the reason.

It fixes everything else without asking, when all its checks pass. To decide about every fix yourself, run this once, with `--user` at the end for all your projects:

```text
/aivv --config-set fix_apply_policy='{"code-bug":"ask","design-flaw":"ask","process-violation":"ask","documentation-gap":"ask"}'
```

Without a review ID, `/aivv-fix` takes the latest review of this session and what you asked to have fixed.

You can also choose in the HTML report what to fix, what can wait and what stays as it is. Copy your choices there and paste them to your agent with `/aivv-fix --resolve <review-id>`. A problem that you accept (**Won't fix**) is left out of later fixes, but a review can still report it. `/aivv-fix --list-wont-fix` shows what you accepted.

## Find an old review

| To | Run |
| --- | --- |
| See all reviews on one page | `/aivv-view` |
| Read one as text (the start of the ID is enough) | `/aivv-view <review-id>` |
| Open one as a page | `/aivv-view <review-id> --html` |

Run these in the project that you reviewed. Each clone and each worktree has its own history. If you moved the project, AIVV says where its old reviews are, and your agent can import them. If it does not, for example after a move to another disk, tell your agent the old path.

## When you want more

- `--reviewers=2` for risky or unclear work.
- `--lens=code`, `--lens=sec` or `--lens=visual` for one focus. `--lens=general,sec` uses one reviewer for each.
- `--multi-model --reviewers=2` for reviewers of other AI companies. AIVV shows what it would send and asks first.
- `--full` for broad coverage. It starts 14 reviewers.
- `/aivv --setup` to change your defaults, and `/aivv --help` for every option.

## Words you will meet

- **Reviewer**: a separate agent that reads the work and has not seen your conversation.
- **Lens**: what a reviewer looks for, such as security or accessibility.
- **Brief**: what your agent tells the reviewer about the work.
- **Calibration**: notes on which findings turned out right or wrong. `/aivv-calibrate` adds them up.

More: [settings](configuration.md), [how AIVV works and how far to trust it](methodology.md), [where your data goes](https://github.com/iliaim/AIVV/blob/main/INSTALL.md#your-data).
