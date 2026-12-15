import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { RuleTrialsError } from '../src/engine/errors.js';
import { buildReport, exportRecords, importRecords, loadRecords, type RunRecord } from '../src/engine/report.js';
import { scoreRun } from '../src/engine/score.js';
import { prepare, scoreSolution, tempRoot } from './helpers.js';

function record(overrides: Partial<RunRecord> = {}): RunRecord {
  return {
    id: 'shared-1',
    source: 'real',
    client: 'cursor',
    model: 'model-x',
    clientVersion: '1.0.0',
    date: '2026-12-01T10:00:00Z',
    suite: 'acme-monorepo',
    case: 'scoped-change',
    functional: 'pass',
    rules: 'fail',
    origin: 'import',
    ...overrides,
  };
}

describe('results matrix', () => {
  it('a client with no runs shows no data', () => {
    const report = buildReport([]);
    assert.equal(report.matrix.length, 0);
    for (const c of report.coverage) assert.deepEqual([c.realRuns, c.status], [0, 'no_data']);
  });

  it('keeps synthetic rows apart and never counts them as client coverage', async () => {
    const root = tempRoot();
    await scoreSolution(root, 'scoped-change', 'correct');
    await scoreSolution(root, 'scoped-change', 'broken');
    const report = buildReport(loadRecords(root));
    assert.equal(report.matrix.length, 1);
    assert.equal(report.matrix[0]?.source, 'synthetic');
    assert.equal(report.matrix[0]?.repetitions, 2);
    assert.equal(report.matrix[0]?.bothPasses, 1);
    assert.ok(report.coverage.every((c) => c.status === 'no_data'));
  });

  it('groups repetitions and counts the two scores separately', () => {
    const report = buildReport([
      record({ id: 'a', functional: 'pass', rules: 'fail' }),
      record({ id: 'b', functional: 'fail', rules: 'pass', date: '2026-12-02T10:00:00Z' }),
      record({ id: 'c', functional: 'pass', rules: 'pass', date: '2026-11-30T10:00:00Z' }),
    ]);
    const row = report.matrix[0];
    assert.equal(report.matrix.length, 1);
    assert.deepEqual(
      [row?.repetitions, row?.functionalPasses, row?.rulePasses, row?.bothPasses],
      [3, 2, 2, 1],
    );
    assert.equal(row?.firstDate, '2026-11-30T10:00:00Z');
    assert.equal(row?.lastDate, '2026-12-02T10:00:00Z');
    assert.equal(report.coverage.find((c) => c.client === 'cursor')?.status, 'has_data');
    assert.equal(report.coverage.find((c) => c.client === 'codex')?.status, 'no_data');
  });

  it('a scored manual run is real data for its client', async () => {
    const root = tempRoot();
    const { runDir } = prepare(root, { client: 'antigravity', caseId: 'nested-create', model: 'm', clientVersion: '2' });
    await scoreRun(runDir);
    const report = buildReport(loadRecords(root));
    assert.equal(report.coverage.find((c) => c.client === 'antigravity')?.status, 'has_data');
  });
});

describe('import and export', () => {
  it('imports a results file once and reports duplicates', () => {
    const root = tempRoot();
    const file = join(root, 'shared.json');
    writeFileSync(file, JSON.stringify({ schema: 'ruletrials/results@1', records: [record()] }));
    const first = importRecords(root, file);
    assert.deepEqual([first.imported, first.duplicate], [1, false]);
    const second = importRecords(root, file);
    assert.deepEqual([second.imported, second.duplicate], [0, true]);
    assert.equal(readdirSync(join(root, 'results')).length, 1);
    assert.equal(loadRecords(root)[0]?.origin, 'import');
  });

  it('rejects an invalid results file with an input error', () => {
    const root = tempRoot();
    const file = join(root, 'bad.json');
    writeFileSync(file, JSON.stringify({ schema: 'ruletrials/results@1', records: [{ ...record(), date: 'yesterday' }] }));
    assert.throws(() => importRecords(root, file), (e: unknown) => e instanceof RuleTrialsError && e.kind === 'input');
  });

  it('rejects a record with an unknown source, so synthetic and real stay labelled', () => {
    const root = tempRoot();
    const file = join(root, 'bad-source.json');
    writeFileSync(file, JSON.stringify({ schema: 'ruletrials/results@1', records: [{ ...record(), source: 'estimated' }] }));
    assert.throws(() => importRecords(root, file), /Cannot import/);
  });

  it('exports local runs only, not imported ones', async () => {
    const root = tempRoot();
    await scoreSolution(root, 'naming-modify', 'correct');
    const file = join(root, 'shared.json');
    writeFileSync(file, JSON.stringify({ schema: 'ruletrials/results@1', records: [record()] }));
    importRecords(root, file);
    const exported = exportRecords(root);
    assert.equal(exported.records.length, 1);
    assert.equal(exported.records[0]?.source, 'synthetic');
  });
});
