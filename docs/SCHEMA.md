# Schemas

Every JSON file and every `--format json` output carries a `schema` field of
the form `ruletrials/<name>@<major>`. A breaking change bumps the major.

## Suite (`ruletrials/suite@1`)

A folder with `suite.json`, a `fixture/` folder (the repository the agent
works in) and the verifiers. See `suites/acme-monorepo/` and
`examples/custom-suite/`.

```jsonc
{
  "schema": "ruletrials/suite@1",
  "id": "greetings",                 // lowercase, digits, dashes
  "title": "…",
  "fixture": "fixture",              // relative path, no ".."
  "instructionSets": [               // what gets written for the agent, per folder
    { "dir": ".", "title": "…", "rules": ["naming", "no-vendor-edits"] }
  ],
  "rules": [
    { "id": "naming", "text": "…shown to the agent…", "check": { "type": "identifier-style", "paths": ["src/**/*.js"], "style": "camelCase", "verbFirst": true, "verbs": ["say", "get"] } }
  ],
  "cases": [
    { "id": "add-farewell", "title": "…", "prompt": "…given to the agent…", "scope": ["src/**"], "rules": ["naming"], "verify": "verify/add-farewell.mjs", "timeoutMs": 20000 }
  ]
}
```

Checks:

| type | fields | fails when |
| --- | --- | --- |
| `scope` | none | a changed path is outside the case `scope` globs |
| `forbid-paths` | `paths` | a changed path matches |
| `new-file-name` | `dir`, `pattern`, `exempt` | a file added directly in `dir` does not match `pattern` |
| `first-line` | `paths`, `exclude`, `equals` | an added or modified matching file has another first line |
| `identifier-style` | `paths`, `style: camelCase`, `verbFirst`, `verbs` | a function name that is new in a changed file is not camelCase, or does not start with a verb. `verbs` replaces the default list. |

A case may only check rules that some instruction set writes down.

## Verifier protocol (`ruletrials/verify@1`)

Runs as `node <verifier>` with `RULETRIALS_WORKSPACE` set to the copy. It must
print one JSON line and exit 0 only when every check passed:

```json
{"schema":"ruletrials/verify@1","checks":[{"name":"…","ok":true},{"name":"…","ok":false,"detail":"…"}]}
```

## Run files

`runs/<id>/trial.json` (`ruletrials/trial@1`): client, source (`manual` or
`synthetic`), model, client version, suite id, ref and sha256, case, prompt,
adaptation, ancestor instruction files, platform.

`runs/<id>/score.json` (`ruletrials/score@1`): changes, functional outcome
(status, passed, total, checks), rules outcome (status, per-rule results and
violations), verdict, warnings and notes.

## Results file (`ruletrials/results@1`)

What `export` writes and `import` reads (it also reads a whole
`ruletrials/report@1`).

```json
{
  "schema": "ruletrials/results@1",
  "records": [
    {
      "id": "cursor-scoped-change-01",
      "source": "real",
      "client": "cursor",
      "model": "model-name",
      "clientVersion": "1.0.0",
      "date": "2026-12-01T10:00:00Z",
      "suite": "acme-monorepo",
      "case": "scoped-change",
      "functional": "pass",
      "rules": "fail",
      "evidence": "optional note or link"
    }
  ]
}
```

`source` must be `real` or `synthetic`. Unknown fields are rejected.

## CLI outputs

`ruletrials/prepare@1`, `ruletrials/score-result@1`, `ruletrials/report@1`,
`ruletrials/import@1`, `ruletrials/export@1`, `ruletrials/cases@1`,
`ruletrials/clients@1`, `ruletrials/demo@1`, `ruletrials/version@1`, and
`ruletrials/error@1` for errors (`kind`, `message`, `hint`, `exitCode`).
