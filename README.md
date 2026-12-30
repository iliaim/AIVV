# AIVV: Agentic Independent Validation & Verification

AIVV gets a second opinion on your AI agent's work. It starts a separate agent that has not seen your conversation, gives it your files and a short brief, and reports the problems it finds, with evidence and a way to check each one. When you ask for it, it also fixes them.

It reviews code, plans, documents and decisions. It runs in Claude Code. It also works in Codex and Antigravity, with [limits](INSTALL.md#host-support).

## Try it in Claude Code

You need [Git, Node.js 22 or later, Bash and jq](INSTALL.md#requirements). In Claude Code, run:

```text
/plugin marketplace add iliaim/AIVV
/plugin install aivv@aivv
```

Restart Claude Code, open a project and run `/aivv <file>` with a file that you know well. Later, run `/aivv` alone when your agent has done some work.

| To | Run | Changes your project? |
| --- | --- | --- |
| Review the work of this session | `/aivv` | No |
| Review a file, or a plan before you build it | `/aivv <file>`, `/aivv --plan <file>` | No |
| Open a saved review | `/aivv-view <review-id>` | No |
| See what a fix would do | `/aivv-fix --review-id=<review-id> --dry-run` | No |
| Fix what the review found | `/aivv-fix --review-id=<review-id>` | Yes. It asks you first about improvements, unclear causes and [risky changes](plugin/.aivv/user-guide.md#fix-what-it-found). The rest it fixes without asking. |

For Codex, Antigravity, updates and removal, see [INSTALL.md](INSTALL.md).

## What a finding looks like

A made-up example, shortened:

```text
CRITICAL F001
  The total leaves out the last item of the order.
  src/totals.js:4
  Why it matters: Every order is charged too little.
  Evidence:
    File: src/totals.js:4
      for (let i = 0; i < items.length - 1; i++) {
  Suggested fix: Let the loop run while i < items.length.
    How to check: total([{ price: 500, quantity: 1 }]) returns 0 and should return 500.
  Details: high confidence · code-bug
```

## What it costs

AIVV is free. It uses the AI plan that you already have. A review starts one extra agent, unless you ask for more: `--full` starts 14. A fix usually starts several, because separate agents look for the cause, question the plan and check the result.

## How far to trust it

- The reviewer usually runs on the same AI model as your agent, so both can miss the same thing. Two reviewers who agree are not proof.
- Your agent writes the brief that the reviewer gets.
- A reviewer reads. It does not run your code or your tests.
- Nobody has published how often its findings are right. Check a finding before you act on it.
- It does not replace tests, security testing or review by people.

[How AIVV works](plugin/.aivv/methodology.md) explains this in more detail.

## Where your data goes

Your files go to the AI provider that your agent already uses. Reviewers may also search the web to check a fact. Reviews are saved on your computer, outside the project. Other AI companies and GitHub are involved only if you use those features. See [your data](INSTALL.md#your-data).

## More

[User guide](plugin/.aivv/user-guide.md) · [Settings](plugin/.aivv/configuration.md) · [How it works](plugin/.aivv/methodology.md) · [Release notes](RELEASE_NOTES.md) · [Roadmap](docs/roadmap.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT License](LICENSE)
