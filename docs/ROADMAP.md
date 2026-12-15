# Roadmap

## 0.1.0 (this release)

- Bundled JavaScript suite with three equivalent cases.
- Rule layouts for Claude Code, Codex, Cursor, Antigravity and a control.
- Manual mode: exact prompt, then scoring of diff, new files and functional checks.
- Demo with labelled synthetic solutions.
- Results matrix with import and export, real and synthetic kept apart.
- CLI with JSON output, MCP server over stdio.

## Next

1. Record real runs for each client and publish the evidence in `docs/evidence/`.
2. Confirm MCP detection and a tool call in Codex, Cursor and Antigravity.
3. A Python suite, so the naming check is not tied to JavaScript.
4. A parser-based naming check (for example with the TypeScript compiler API) behind the same rule type.
5. `ruletrials compare`: same client with rules against `control`, as an A/B table.
6. HTML report for sharing a matrix.
7. Optional run transcripts attached as evidence, kept out of the scores.
