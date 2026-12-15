# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-15

### Added

- Bundled suite `acme-monorepo`: a synthetic JavaScript monorepo with three
  equivalent cases (`naming-modify`, `nested-create`, `scoped-change`) and
  functional verifiers kept outside the editable copy.
- Rule layouts for Claude Code (`CLAUDE.md`), OpenAI Codex (`AGENTS.md`),
  Cursor (`.cursor/rules/*.mdc`), Google Antigravity (`.agents/rules/*.md`),
  a no-rules `control` and a `synthetic` reference client.
- Manual mode: `prepare` creates a disposable copy and the exact prompt;
  `score` evaluates the diff, new files and functional checks, with two
  independent scores and a combined verdict.
- Rule checks: `scope`, `forbid-paths`, `new-file-name`, `first-line`,
  `identifier-style`.
- Demo with labelled synthetic solutions (`ruletrials demo`).
- Results matrix (`report`) in human, JSON, Markdown and CSV form, with
  `import` and `export`. Real and synthetic results are kept apart, and
  clients without real runs show `no_data`.
- CLI with versioned JSON output and documented exit codes.
- MCP server over stdio with `prepare_trial`, `score_trial`, `list_cases` and
  `get_report`.
- Example MCP configs for the four clients, a custom suite example, docs and CI.

[0.1.0]: https://github.com/victorbarrera1/ruletrials/releases/tag/v0.1.0
