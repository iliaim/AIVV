# AIVV — Agentic Independent Validation & Verification

AIVV gives an AI coding agent a second opinion. It can send fresh reviewers a scoped packet to check your code, documents, plans, or decisions, then help investigate and fix what they find. Start with `/aivv`; reopen a saved result with `/aivv-view`, then decide whether to preview a fix. See [host support](INSTALL.md#host-support) for where each route is available.

## What it does

- `/aivv` announces the resolved scope and approach for a clear explicit read-only review, then proceeds. It asks when scope, authority, or material boundaries are unclear; use `--ask-scope` to request confirmation each run. Use `--reviewers=N` for multiple reviewers or `--lens=code` for a code-focused review.
- `/aivv-fix` investigates and remediates selected findings through explicit safety gates.
- `/aivv-calibrate` supports project-specific calibration.
- `/aivv-view` reads AIVV review and fix records.

AIVV reviews static artifacts. It does not replace runtime tests, security testing, or independent organizational review. Multiple model instances can share correlated reasoning, so reviewer agreement is not proof of correctness. See [the methodology](plugin/.aivv/methodology.md).

## Install

In Claude Code, add the marketplace and install AIVV:

```text
/plugin marketplace add iliaim/AIVV
/plugin install aivv@aivv
```

Restart Claude Code, then run `/aivv`.

In Codex, add the native plugin:

```bash
codex plugin marketplace add iliaim/AIVV --ref main
codex plugin add aivv@aivv
```

See [INSTALL.md](INSTALL.md) for Antigravity CLI, the Codex reviewer profiles, Hermes Agent skill discovery, and upgrades and removal.

## Documentation

- [Installation and data handling](INSTALL.md)
- [User guide](plugin/.aivv/user-guide.md)
- [Methodology](plugin/.aivv/methodology.md)
- [Runtime contract](plugin/.aivv/runtime-contract.md)
- [Host and provider adapters](plugin/.aivv/platform-adapters/README.md)
- [Roadmap](docs/roadmap.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md). For security reports, see [SECURITY.md](SECURITY.md).

AIVV is licensed under the [MIT License](LICENSE).
