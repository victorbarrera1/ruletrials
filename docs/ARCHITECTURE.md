# Architecture

RuleTrials is a small TypeScript library with two front ends: a CLI and an
MCP server over stdio. Both call the same engine in `src/engine/`.

```text
suites/<id>/suite.json ──► suite.ts (load + validate)
        │                         │
        │                         ▼
        │              adapters.ts (render rules per client)
        ▼                         │
fixture/ ──copy──► trial.ts: runs/<id>/{workspace, baseline, PROMPT.md, trial.json}
                                  │
            the agent edits workspace/ (or synthetic.ts applies a labelled change)
                                  │
                                  ▼
score.ts ── snapshot.ts (baseline vs workspace manifest)
   ├── verify.ts  → runs suites/<id>/verify/<case>.mjs in a separate node process
   ├── checks.ts  → rule checks on the observable change
   └── patch.ts   → changes.diff
                                  │
                                  ▼
            runs/<id>/score.json ──► report.ts (matrix, import, export)
```

## Modules

| File | Job |
| --- | --- |
| `engine/suite.ts` | Zod schema for `ruletrials/suite@1` plus cross-checks: unknown rule ids, rules checked but never told to the agent, missing verifiers or fixture, invalid regexes. |
| `engine/adapters.ts` | Renders the common instruction sets for each client: `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/*.mdc`, `.agents/rules/*.md`. `control` writes nothing. Records the adaptation without file contents. |
| `engine/trial.ts` | Prepares a run: copies the fixture to `workspace/` and `baseline/`, writes the rules, takes a sha256 manifest, writes `PROMPT.md` and `trial.json`, and optionally makes a git baseline commit inside the workspace (with its own identity, so global git config is untouched). Warns about instruction files in folders above the workspace. |
| `engine/snapshot.ts` | Manifests (sha256 per file, no symlink following) and added / modified / deleted sets. |
| `engine/verify.ts` | Runs a verifier with `process.execPath`, a minimal environment, a timeout (SIGKILL) and a 2 MB output cap. Reads the last JSON line. |
| `engine/checks.ts` | Rule checks: `scope`, `forbid-paths`, `new-file-name`, `first-line`, `identifier-style`. A rule that the change does not exercise is `skip`. An unchanged workspace gives `no_changes`. |
| `engine/score.ts` | Combines both scores, writes `score.json` and `changes.diff`. Verdict is `pass` only when both pass. |
| `engine/report.ts` | Builds the matrix, grouped by source, client, model, version, suite and case. Imports and exports results files. Coverage counts real runs only. |
| `engine/synthetic.ts`, `engine/demo.ts` | Labelled hand-written solutions and the demo that scores them with the same code path as real runs. |
| `cli.ts`, `output.ts` | Argument parsing (`node:util` parseArgs), human output, versioned JSON, exit codes. |
| `mcp/server.ts` | `McpServer` with four tools. Paths are confined to `<root>/runs`. Logs to stderr. |

## Decisions

- **Verifiers outside the copy.** The agent never sees or edits the tests that
  judge it. They import the workspace through `RULETRIALS_WORKSPACE`.
- **Observable rules only.** Every rule has a check that can be decided from the
  diff. Rules that need judgement (for example "write clear comments") are left
  out on purpose.
- **No inference about reading.** The score says what changed, never what the
  model read. Layout notes explain how each client loads nested rules.
- **Synthetic vs real is a hard label.** `source` is set at prepare time and is
  part of the matrix key. Imported files must say which one they are.
- **No network.** Nothing in the engine opens a connection.
