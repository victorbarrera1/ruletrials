# Contributing to RuleTrials

Thanks for helping. Issues and pull requests are welcome in English or Spanish.

## Set up

```bash
npm ci
npm test          # build + all tests
npm run test:mcp  # MCP protocol smoke test
npm run demo
```

Node.js 22 or later. No network access or API keys are needed.

## Branches and commits

- `main` holds releases, `develop` holds the next one.
- Work on `feature/<topic>` branched from `develop`, and open the pull request against `develop`.
- Small commits, one topic each, in the form `type(scope): description`
  (`feat`, `fix`, `docs`, `test`, `chore`, `refactor`).
- Releases go through `release/<version>`, are merged into `main` with
  `--no-ff`, tagged `v<version>`, and merged back into `develop`.

## What a good change looks like

- Strict TypeScript, no `any` in `src/`.
- New behaviour comes with a test in `test/`.
- CLI output changes keep `--format json` stable. A breaking change to a JSON
  shape bumps the `@major` in its `schema` field.
- Results stay honest: never present synthetic data as real, never fill in a
  client you have not run, and do not infer what a model read.

## Adding a case or a suite

Copy `examples/custom-suite/`, then read [docs/SCHEMA.md](docs/SCHEMA.md).
Every rule needs a check that can be decided from the change alone, and the
verifier stays outside `fixture/`.

## Reporting a real run

Open an issue with the "Run report" template and attach the file from
`ruletrials export`. Include client version, model and OS. Only run clients
with your own account.

## Good first task

Add a check type `max-files-changed` (fails when a change touches more than
`n` files), with a test and an entry in docs/SCHEMA.md.

## Conduct

Be kind and specific. Disagree with ideas, not people.
