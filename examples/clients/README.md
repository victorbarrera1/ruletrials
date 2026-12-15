# MCP client configs

Copy the folder for your client into the project where you want to use
RuleTrials, then replace `/path/to/ruletrials` with the absolute path of your
clone (after `npm ci && npm run build`). `--root .` keeps `runs/` and
`results/` in that project.

| Client | File | Status |
| --- | --- | --- |
| Claude Code | `claude-code/.mcp.json` | Detected and connected with Claude Code 2.1.347 on Linux. Agent tool call not verified. See [evidence](../../docs/evidence/claude-code-2.1.347-linux.txt). |
| OpenAI Codex | `codex/.codex/config.toml` | Pending: not installed in the test environment. Format taken from the Codex docs. |
| Cursor | `cursor/.cursor/mcp.json` | Pending: not installed in the test environment. |
| Google Antigravity | `antigravity/.agents/mcp_config.json` | Pending: not installed in the test environment. Format taken from the Antigravity docs. |

"Pending" means nobody has checked it yet with that client. The protocol test
(`npm run test:mcp`) proves the server speaks MCP over stdio; it does not prove
that a given editor finds or calls it.

Once the package is published, `"command": "npx", "args": ["-y", "ruletrials", "mcp", "--root", "."]`
will work too. It is not published yet.
