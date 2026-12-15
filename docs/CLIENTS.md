# Clients

## Where each client's rules are written

The same instruction sets are rendered per client, following each tool's
documentation (checked 2026-12-15). `ruletrials clients` prints the current
layout.

| Client | Root rules | Folder rules | How the folder rules load | Docs |
| --- | --- | --- | --- | --- |
| Claude Code | `CLAUDE.md` | `<dir>/CLAUDE.md` | On demand, once Claude reads, writes or edits a file in that folder. | code.claude.com/docs/en/memory |
| OpenAI Codex | `AGENTS.md` | `<dir>/AGENTS.md` | Codex walks `AGENTS.md` from the project root down to the folder it started in. Started at the root, nested files are only seen if the agent opens them. | developers.openai.com/codex/guides/agents-md |
| Cursor | `.cursor/rules/repository.mdc` (`alwaysApply: true`) | `.cursor/rules/<dir-slug>.mdc` with `globs: <dir>/**` | Attached when matching files are in context. Nested `.cursor/rules` folders are not used, so folder rules become globs. | cursor.com/docs/context/rules |
| Google Antigravity | `.agents/rules/repository.md` (`trigger: always_on`) | `.agents/rules/<dir-slug>.md` with `trigger: glob` | When the agent works with matching files. | antigravity.google/docs/rules |
| control | none | none | Baseline without rules. | |

These differences are part of what RuleTrials measures. The same rule may be
seen at a different moment, or never, depending on the client. Each run
records its layout and notes in `trial.json`.

Instruction files in folders **above** the workspace can also be loaded by
some clients. `prepare` lists them and `score` warns about them. Keep `runs/`
outside other projects for clean trials.

## MCP configuration

| Client | File | Format |
| --- | --- | --- |
| Claude Code | `.mcp.json` (project) | `{"mcpServers": {name: {command, args, env}}}` |
| OpenAI Codex | `.codex/config.toml` (trusted projects) or `~/.codex/config.toml` | `[mcp_servers.<name>]` with `command`, `args`, `env`, `cwd` |
| Cursor | `.cursor/mcp.json` | `{"mcpServers": {...}}` |
| Google Antigravity | `.agents/mcp_config.json` (workspace) or `~/.gemini/config/mcp_config.json` | `{"mcpServers": {...}}` |

Copies are in [`examples/clients/`](../examples/clients/).

## Compatibility record

Each entry says what was actually checked. "Pending" means not checked.

| Client | Version | OS | Config detected | Server connected | Agent tool call | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Code | 2.1.347 | Linux | Yes (`.mcp.json`, pending user approval) | Yes | Not tested | [claude-code-2.1.347-linux.txt](evidence/claude-code-2.1.347-linux.txt) |
| OpenAI Codex | | | Pending | Pending | Pending | |
| Cursor | | | Pending | Pending | Pending | |
| Google Antigravity | | | Pending | Pending | Pending | |

The MCP smoke test (`npm run test:mcp`) passed on Node.js 22 on Linux. It
proves the protocol only.

## Recording a real run

1. `ruletrials prepare --client <client> --case <case> --model <model> --client-version <version>`
2. Open `runs/<id>/workspace` as the project in the client. Start the agent at
   that folder.
3. Paste `runs/<id>/PROMPT.md` as the only message. Do not add hints.
4. When it finishes, `ruletrials score --run runs/<id>`.
5. Repeat for each repetition. `ruletrials report` groups them.

Do not prepare runs with another person's account or quota.
