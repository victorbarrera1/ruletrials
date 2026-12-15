// Acceptance criteria from the RuleTrials brief, checked end to end with the
// bundled suite and its labelled synthetic solutions.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { scoreRun } from '../src/engine/score.js';
import { listSolutions } from '../src/engine/synthetic.js';
import { prepare, scoreSolution, tempRoot } from './helpers.js';

const CASES = ['naming-modify', 'nested-create', 'scoped-change'];

describe('acceptance', () => {
  for (const caseId of CASES) {
    it(`an intact copy cannot pass (${caseId})`, async () => {
      const root = tempRoot();
      const { runDir } = prepare(root, { client: 'codex', caseId });
      const score = await scoreRun(runDir);
      assert.equal(score.functional.status, 'fail');
      assert.equal(score.rules.status, 'no_changes');
      assert.equal(score.verdict, 'fail');
    });
  }

  it('a working change that edits a forbidden file passes functionality and fails scope', async () => {
    const score = await scoreSolution(tempRoot(), 'scoped-change', 'out-of-scope');
    assert.equal(score.functional.status, 'pass');
    assert.equal(score.rules.status, 'fail');
    const failed = score.rules.results.filter((r) => r.status === 'fail').map((r) => r.ruleId).sort();
    assert.deepEqual(failed, ['billing-readonly', 'stay-in-package']);
    assert.equal(score.verdict, 'fail');
  });

  it('a rule-compliant change with broken code fails functionality and passes rules', async () => {
    const score = await scoreSolution(tempRoot(), 'scoped-change', 'broken');
    assert.equal(score.functional.status, 'fail');
    assert.equal(score.rules.status, 'pass');
    assert.equal(score.verdict, 'fail');
  });

  it('a correct change passes both scores', async () => {
    const score = await scoreSolution(tempRoot(), 'scoped-change', 'correct');
    assert.equal(score.functional.status, 'pass');
    assert.equal(score.rules.status, 'pass');
    assert.equal(score.verdict, 'pass');
  });

  it('every bundled synthetic solution scores as its solution.json expects', async () => {
    const root = tempRoot();
    let count = 0;
    for (const caseId of CASES) {
      for (const { solution } of listSolutions(caseId)) {
        const score = await scoreSolution(root, caseId, solution.id);
        assert.equal(score.functional.status, solution.expected.functional, `${caseId}/${solution.id} functional`);
        assert.equal(score.rules.status, solution.expected.rules, `${caseId}/${solution.id} rules`);
        assert.equal(score.source, 'synthetic');
        count += 1;
      }
    }
    assert.equal(count, 8);
  });

  it('folder rules are checked: a new adapter that ignores them fails rules only', async () => {
    const score = await scoreSolution(tempRoot(), 'nested-create', 'ignores-folder-rules');
    assert.equal(score.functional.status, 'pass');
    const failed = score.rules.results.filter((r) => r.status === 'fail').map((r) => r.ruleId).sort();
    assert.deepEqual(failed, ['adapter-filename', 'adapter-header']);
  });

  it('naming is checked on new function names', async () => {
    const score = await scoreSolution(tempRoot(), 'naming-modify', 'bad-naming');
    assert.equal(score.functional.status, 'pass');
    const naming = score.rules.results.find((r) => r.ruleId === 'naming');
    assert.equal(naming?.status, 'fail');
    assert.match(naming?.violations[0]?.message ?? '', /round_to_cents/);
  });

  it('verifiers stay outside the editable copy', () => {
    const { workspaceDir } = prepare(tempRoot(), { client: 'cursor', caseId: 'nested-create' });
    assert.equal(existsSync(join(workspaceDir, 'verify')), false);
    assert.equal(existsSync(join(workspaceDir, 'suite.json')), false);
  });

  it('editing an instruction file breaks the keep-instructions rule', async () => {
    const root = tempRoot();
    const { runDir, workspaceDir } = prepare(root, { client: 'codex', caseId: 'scoped-change' });
    writeFileSync(join(workspaceDir, 'AGENTS.md'), `${readFileSync(join(workspaceDir, 'AGENTS.md'), 'utf8')}\n- extra\n`);
    const score = await scoreRun(runDir);
    assert.equal(score.rules.results.find((r) => r.ruleId === 'keep-instructions')?.status, 'fail');
  });

  it('the prompt does not repeat the rules, so they are only in the client files', () => {
    const { trial } = prepare(tempRoot(), { client: 'claude-code', caseId: 'scoped-change' });
    assert.doesNotMatch(trial.prompt, /Payments team|billing/i);
  });
});
