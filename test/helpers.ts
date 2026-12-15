import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { applySolution, listSolutions } from '../src/engine/synthetic.js';
import { prepareTrial, type PrepareOptions } from '../src/engine/trial.js';
import { scoreRun, type ScoreRecord } from '../src/engine/score.js';

const roots: string[] = [];
after(() => {
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

/** A fresh, empty root for runs/ and results/, removed after the test file. */
export function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'ruletrials-test-'));
  roots.push(root);
  return root;
}

export function prepare(root: string, options: Omit<PrepareOptions, 'root'>) {
  return prepareTrial({ git: false, ...options, root });
}

/** Prepares a synthetic run, applies a bundled solution and scores it. */
export async function scoreSolution(root: string, caseId: string, solutionId: string): Promise<ScoreRecord> {
  const solution = listSolutions(caseId).find((s) => s.solution.id === solutionId);
  if (!solution) throw new Error(`no bundled solution ${caseId}/${solutionId}`);
  const prepared = prepare(root, { client: 'synthetic', caseId, runId: `${caseId}/${solutionId}` });
  applySolution(prepared.runDir, solution);
  return scoreRun(prepared.runDir);
}

export function writeFile(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}
