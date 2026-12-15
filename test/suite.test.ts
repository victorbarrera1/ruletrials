import assert from 'node:assert/strict';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { RuleTrialsError } from '../src/engine/errors.js';
import { BUNDLED_SUITES_DIR, EXAMPLES_DIR } from '../src/engine/meta.js';
import { findCase, loadSuite, parseSuite, rulesForCase } from '../src/engine/suite.js';
import { tempRoot } from './helpers.js';

function bundledRaw(): Record<string, any> {
  return JSON.parse(readFileSync(join(BUNDLED_SUITES_DIR, 'acme-monorepo', 'suite.json'), 'utf8'));
}

function expectInvalid(raw: unknown, pattern: RegExp): void {
  assert.throws(
    () => parseSuite(raw, join(BUNDLED_SUITES_DIR, 'acme-monorepo'), 'test'),
    (e: unknown) => e instanceof RuleTrialsError && e.kind === 'input' && pattern.test(e.message),
  );
}

describe('suite loading', () => {
  it('loads the bundled suite by default with three cases', () => {
    const loaded = loadSuite();
    assert.equal(loaded.suite.id, 'acme-monorepo');
    assert.equal(loaded.ref, 'bundled:acme-monorepo');
    assert.deepEqual(loaded.suite.cases.map((c) => c.id).sort(), ['naming-modify', 'nested-create', 'scoped-change']);
    assert.match(loaded.sha256, /^[0-9a-f]{64}$/);
  });

  it('case rules include folder rules only where the case needs them', () => {
    const loaded = loadSuite();
    const nested = rulesForCase(loaded, findCase(loaded, 'nested-create')).map((r) => r.id);
    const scoped = rulesForCase(loaded, findCase(loaded, 'scoped-change')).map((r) => r.id);
    assert.ok(nested.includes('adapter-filename'));
    assert.ok(!scoped.includes('adapter-filename'));
  });

  it('rejects an unknown case with an input error', () => {
    assert.throws(() => findCase(loadSuite(), 'nope'), (e: unknown) => e instanceof RuleTrialsError && e.kind === 'input');
  });

  it('rejects an unknown bundled suite', () => {
    assert.throws(() => loadSuite('bundled:does-not-exist'), /Unknown bundled suite/);
  });

  it('rejects a rule reference that does not exist', () => {
    const raw = bundledRaw();
    raw.cases[0].rules.push('ghost-rule');
    expectInvalid(raw, /unknown rule "ghost-rule"/);
  });

  it('rejects a checked rule that no instruction set tells the agent about', () => {
    const raw = bundledRaw();
    raw.instructionSets[0].rules = raw.instructionSets[0].rules.filter((r: string) => r !== 'naming');
    expectInvalid(raw, /no instruction set tells the agent/);
  });

  it('rejects a missing verifier and an invalid pattern', () => {
    const raw = bundledRaw();
    raw.cases[0].verify = 'verify/missing.mjs';
    raw.rules.find((r: any) => r.check.type === 'new-file-name').check.pattern = '([';
    expectInvalid(raw, /verifier verify\/missing\.mjs not found[\s\S]*not a valid regular expression|not a valid regular expression[\s\S]*verifier/);
  });

  it('rejects paths that escape the suite folder', () => {
    const raw = bundledRaw();
    raw.cases[0].verify = '../outside.mjs';
    expectInvalid(raw, /relative POSIX path/);
  });

  it('rejects unknown fields', () => {
    const raw = bundledRaw();
    raw.extra = true;
    expectInvalid(raw, /extra/);
  });

  it('loads a custom suite from a folder', () => {
    const loaded = loadSuite(join(EXAMPLES_DIR, 'custom-suite'));
    assert.equal(loaded.suite.id, 'greetings');
    assert.equal(loaded.ref, join(EXAMPLES_DIR, 'custom-suite', 'suite.json'));
  });

  it('reports a broken suite file found on disk', () => {
    const dir = join(tempRoot(), 'suite');
    cpSync(join(EXAMPLES_DIR, 'custom-suite'), dir, { recursive: true });
    rmSync(join(dir, 'fixture'), { recursive: true });
    writeFileSync(join(dir, 'notes.txt'), 'x');
    assert.throws(() => loadSuite(dir), /fixture folder "fixture" not found/);
  });
});
