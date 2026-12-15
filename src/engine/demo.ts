import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { inputError } from './errors.js';
import { TOOL } from './meta.js';
import { scoreRun, type ScoreRecord } from './score.js';
import { findCase, loadSuite } from './suite.js';
import { applySolution, listSolutions, type Solution } from './synthetic.js';
import { prepareTrial, RUNS_DIR } from './trial.js';

export const DEMO_RUN_GROUP = 'demo';
const MARKER = '.ruletrials-demo';

export interface DemoRow {
  solution: string;
  description: string;
  runId: string;
  changedFiles: string[];
  functional: { status: string; passed: number; total: number };
  rules: { status: string; passed: number; failed: number; skipped: number; failedRules: string[] };
  verdict: string;
  expected: Solution['expected'];
  matchesExpectation: boolean;
}

export interface DemoResult {
  schema: 'ruletrials/demo@1';
  tool: { name: string; version: string };
  case: { id: string; title: string; prompt: string };
  runsDir: string;
  synthetic: true;
  rows: DemoRow[];
  ok: boolean;
}

/**
 * Runs the bundled synthetic solutions of one case through the same engine as
 * real trials. Every change is hand-written and labelled SYNTHETIC; no agent runs.
 */
export async function runDemo(options: { root: string; caseId?: string }): Promise<DemoResult> {
  const caseId = options.caseId ?? 'scoped-change';
  const loaded = loadSuite();
  const testCase = findCase(loaded, caseId);
  const solutions = listSolutions(caseId);
  if (solutions.length === 0) throw inputError(`No synthetic solutions bundled for case ${caseId}.`);

  const groupDir = join(resolve(options.root), RUNS_DIR, DEMO_RUN_GROUP);
  if (existsSync(groupDir)) {
    if (!existsSync(join(groupDir, MARKER))) {
      throw inputError(`${groupDir} exists and was not created by the demo.`, 'Move it away or run the demo with another --root.');
    }
    rmSync(groupDir, { recursive: true, force: true });
  }

  const rows: DemoRow[] = [];
  for (const { solution, dir } of solutions) {
    const prepared = prepareTrial({
      root: options.root,
      client: 'synthetic',
      caseId,
      runId: `${DEMO_RUN_GROUP}/${solution.id}`,
      source: 'synthetic',
    });
    writeFileSync(join(groupDir, MARKER), 'Created by `ruletrials demo`. Safe to delete.\n');
    applySolution(prepared.runDir, { solution, dir });
    const score: ScoreRecord = await scoreRun(prepared.runDir);
    const matches = score.functional.status === solution.expected.functional && score.rules.status === solution.expected.rules;
    rows.push({
      solution: solution.id,
      description: solution.description,
      runId: score.runId,
      changedFiles: [
        ...score.changes.added.map((p) => `+${p}`),
        ...score.changes.modified.map((p) => `~${p}`),
        ...score.changes.deleted.map((p) => `-${p}`),
      ],
      functional: { status: score.functional.status, passed: score.functional.passed, total: score.functional.total },
      rules: {
        status: score.rules.status,
        passed: score.rules.passed,
        failed: score.rules.failed,
        skipped: score.rules.skipped,
        failedRules: score.rules.results.filter((r) => r.status === 'fail').map((r) => r.ruleId),
      },
      verdict: score.verdict,
      expected: solution.expected,
      matchesExpectation: matches,
    });
  }
  return {
    schema: 'ruletrials/demo@1',
    tool: { ...TOOL },
    case: { id: testCase.id, title: testCase.title, prompt: testCase.prompt },
    runsDir: groupDir,
    synthetic: true,
    rows,
    ok: rows.every((r) => r.matchesExpectation),
  };
}
