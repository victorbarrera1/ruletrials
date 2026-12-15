# Custom suite example

A minimal suite you can copy to write your own. It has one fixture, two rules
and one case. The verifier lives in `verify/`, outside the fixture, so the agent
never sees or edits it.

```bash
ruletrials cases --suite examples/custom-suite
ruletrials prepare --suite examples/custom-suite --client claude-code --case add-farewell
# let the agent work in the printed workspace, then:
ruletrials score --run runs/<run-id>
```

The format is described in [docs/SCHEMA.md](../../docs/SCHEMA.md).
