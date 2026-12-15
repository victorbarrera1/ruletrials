# Alternatives

Researched 2026-12-15. Only what was actually read is described.

## agents-md-evals (vltansky/agents-md-evals)

Read. MIT licence, archived on 2026-03-10. Runs A/B evaluations of an
instruction file in Claude Code: the same tasks with and without the file,
graded by scripts and a skill. Python plus a Claude Code skill.

- Good for: "does my AGENTS.md help Claude Code on my repo?"
- Not covered: other clients, a fixed cross-client spec, scope rules judged
  apart from functionality, labelled synthetic results.

## AgentContextMap (BLCCoreStudio/AgentContextMap)

Named in the brief as a reference. The repository page could not be read
during research (the request was rate limited), so nothing is claimed about it.

## Research benchmarks

Search also returned OctoBench (arXiv 2601.10343) and the ICLR 2026 paper
"Evaluating AGENTS.md". They study instruction following at benchmark scale.
Neither was read in full for this project, so no comparison is made here.

## Where RuleTrials differs

| | RuleTrials |
| --- | --- |
| Clients | Claude Code, Codex, Cursor, Antigravity, plus a no-rules control |
| Rule spec | Written once, rendered to each client's documented location, adaptation recorded |
| Scores | Functional and rule compliance kept separate, with a combined verdict |
| Verifiers | Outside the editable copy, separate process with a timeout |
| Honesty | Synthetic vs real is a hard label; clients without runs show `no_data`; no guessing what a model read |
| Interfaces | CLI with JSON output and an MCP server over stdio |
| Privacy | Local only, no accounts or network |
