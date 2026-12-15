import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { runCli } from '../src/cli.js';
import { EXAMPLES_DIR } from '../src/engine/meta.js';
import { tempRoot, writeFile } from './helpers.js';

async function cli(args: string[], cwd = tempRoot()) {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, { stdout: (t) => (stdout += t), stderr: (t) => (stderr += t), cwd, env: {} });
  return { code, stdout, stderr, cwd };
}

describe('cli', () => {
  it('prints the version', async () => {
    const r = await cli(['--version']);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /^\d+\.\d+\.\d+\n$/);
  });

  it('exits 2 on an unknown command or option', async () => {
    assert.equal((await cli(['frobnicate'])).code, 2);
    assert.equal((await cli(['report', '--nope'])).code, 2);
  });

  it('returns a versioned JSON error on bad input', async () => {
    const r = await cli(['prepare', '--case', 'scoped-change', '--format', 'json']);
    assert.equal(r.code, 2);
    const body = JSON.parse(r.stdout);
    assert.equal(body.schema, 'ruletrials/error@1');
    assert.equal(body.error.kind, 'usage');
    assert.equal(r.stderr, '');
  });

  it('exits 3 when a run does not exist', async () => {
    const r = await cli(['score', '--run', 'runs/missing']);
    assert.equal(r.code, 3);
    assert.match(r.stderr, /Run not found/);
  });

  it('prepare then score an untouched run: exit 1, or 0 with --exit-zero', async () => {
    const root = tempRoot();
    const p = await cli(['prepare', '--client', 'codex', '--case', 'nested-create', '--run-id', 'one', '--no-git', '--format', 'json'], root);
    assert.equal(p.code, 0);
    assert.equal(JSON.parse(p.stdout).schema, 'ruletrials/prepare@1');
    assert.equal((await cli(['score', '--run', 'runs/one'], root)).code, 1);
    const z = await cli(['score', 'one', '--exit-zero', '--format', 'json'], root);
    assert.equal(z.code, 0);
    const body = JSON.parse(z.stdout);
    assert.equal(body.schema, 'ruletrials/score-result@1');
    assert.equal(body.runs[0].score.rules.status, 'no_changes');
  });

  it('demo exits 0 when every synthetic solution scores as expected', async () => {
    const root = tempRoot();
    const r = await cli(['demo', '--format', 'json'], root);
    assert.equal(r.code, 0);
    const body = JSON.parse(r.stdout);
    assert.equal(body.schema, 'ruletrials/demo@1');
    assert.equal(body.synthetic, true);
    assert.deepEqual(body.rows.map((row: { solution: string }) => row.solution), ['correct', 'out-of-scope', 'unchanged', 'broken']);
    // A second run replaces the earlier demo runs safely.
    assert.equal((await cli(['demo'], root)).code, 0);
  });

  it('demo refuses to delete a runs/demo folder it did not create', async () => {
    const root = tempRoot();
    writeFile(join(root, 'runs', 'demo', 'mine.txt'), 'keep me');
    const r = await cli(['demo'], root);
    assert.equal(r.code, 3);
  });

  it('report supports json, markdown and csv', async () => {
    const root = tempRoot();
    await cli(['demo'], root);
    const json = JSON.parse((await cli(['report', '--format', 'json'], root)).stdout);
    assert.equal(json.schema, 'ruletrials/report@1');
    assert.match((await cli(['report', '--format', 'markdown'], root)).stdout, /### Synthetic runs/);
    assert.match((await cli(['report', '--format', 'csv'], root)).stdout, /^source,client,model/);
    assert.equal((await cli(['report', '--format', 'xml'], root)).code, 2);
  });

  it('runs a custom suite: intact fails, a correct change passes', async () => {
    const root = tempRoot();
    const suite = join(EXAMPLES_DIR, 'custom-suite');
    const p = JSON.parse(
      (await cli(['prepare', '--suite', suite, '--client', 'claude-code', '--case', 'add-farewell', '--run-id', 'g', '--no-git', '--format', 'json'], root)).stdout,
    );
    assert.equal((await cli(['score', 'g'], root)).code, 1);
    writeFile(
      join(p.workspace, 'src', 'greet.js'),
      "import { capitalize } from '../vendor/text.js';\n\nexport function sayHello(name) {\n  return `Hello, ${capitalize(name)}!`;\n}\n\nexport function sayGoodbye(name) {\n  return `Goodbye, ${capitalize(name)}!`;\n}\n",
    );
    const scored = await cli(['score', 'g', '--format', 'json'], root);
    assert.equal(scored.code, 0, scored.stdout);
    assert.equal(JSON.parse(scored.stdout).runs[0].score.verdict, 'pass');
  });

  it('lists cases and clients as JSON', async () => {
    const cases = JSON.parse((await cli(['cases', '--format', 'json'])).stdout);
    assert.equal(cases.cases.length, 3);
    const clients = JSON.parse((await cli(['clients', '--format', 'json'])).stdout);
    assert.deepEqual(
      clients.clients.filter((c: { evaluated: boolean }) => c.evaluated).map((c: { id: string }) => c.id),
      ['antigravity', 'claude-code', 'codex', 'cursor'],
    );
  });
});
