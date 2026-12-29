# OpenAI

[Every provider](README.md#what-is-the-same-for-every-provider) has the common rules.

**Program:** `codex`, signed in with `codex login`.

```bash
codex exec --sandbox read-only --skip-git-repo-check \
  --disable shell_tool -c 'web_search="disabled"' --ephemeral \
  --output-last-message answer.txt [--model "$model"] - < prompt
```

- `--sandbox read-only`: without it, [the sandbox is the one in the user's settings](https://learn.chatgpt.com/docs/developer-commands?surface=cli), which may allow writing.
- `--skip-git-repo-check`: `codex exec` otherwise [needs a Git repository](https://learn.chatgpt.com/docs/non-interactive-mode).
- `--disable shell_tool`, `web_search`, `--ephemeral`: no commands, no web search, no saved session.
- `--output-last-message`: holds only the final answer.
- The user's own MCP servers still start. In every version checked except 0.100.0, Codex refused
  to call their tools.

Checked offline on 2026-12-28 with Codex 0.100.0, 0.130.0, 0.150.0, 0.165.0 and 0.180.0.

**API:** `POST https://api.openai.com/v1/chat/completions`, with `OPENAI_API_KEY` in the header
`Authorization: Bearer`. The request sets `response_format` to `json_object`, which guarantees JSON
but not the right fields. `choices[0].message.content` is the answer. Codex's own saved sign-in is
never used for the API.
