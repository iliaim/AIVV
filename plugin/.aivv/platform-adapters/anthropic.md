# Anthropic

[Every provider](README.md#what-is-the-same-for-every-provider) has the common rules. Inside a Claude
Code session, `dispatch.mjs` does not start `claude`; see
[Claude Code](claude-code.md#reviewers-of-other-providers).

**Program:** `claude`, signed in with `claude auth login`.

```bash
claude --print --output-format text --system-prompt "$role_and_form_of_the_answer" \
  --tools "" --no-session-persistence --model "$model" < prompt
```

- `--tools ""`: no tools at all, so the reviewer only writes text.
- `--system-prompt`: replaces the instructions for a coding agent.
- `--json-schema` is not used: with `--print --output-format text`, `claude` printed nothing.
- The empty folder keeps the project's `CLAUDE.md` out of the review.

Checked offline on 2026-12-28 with Claude Code 2.1.358.

**API:** `POST https://api.anthropic.com/v1/messages`, with `ANTHROPIC_API_KEY` in the header
`x-api-key`. Keys are at [platform.claude.com](https://platform.claude.com/). The request holds the
model, `max_tokens` (16,000) and the prompt. The first `text` block is the answer.
