import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { inputError } from './errors.js';
import { EXAMPLES_DIR } from './meta.js';
import { readTrial, writeTrial } from './trial.js';

export const SolutionSchema = z.strictObject({
  schema: z.literal('ruletrials/synthetic-solution@1'),
  case: z.string(),
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  order: z.number().int().nonnegative().default(0),
  description: z.string().startsWith('SYNTHETIC:'),
  expected: z.strictObject({
    functional: z.enum(['pass', 'fail', 'error']),
    rules: z.enum(['pass', 'fail', 'no_changes']),
  }),
  delete: z.array(z.string()).default([]),
});

export type Solution = z.infer<typeof SolutionSchema>;

export interface LoadedSolution {
  solution: Solution;
  dir: string;
}

export function syntheticDir(caseId: string): string {
  return join(EXAMPLES_DIR, 'synthetic', caseId);
}

export function loadSolution(dir: string): LoadedSolution {
  const file = join(dir, 'solution.json');
  if (!existsSync(file)) throw inputError(`No solution.json in ${dir}`);
  const parsed = SolutionSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) throw inputError(`Invalid synthetic solution ${file}:\n${z.prettifyError(parsed.error)}`);
  return { solution: parsed.data, dir };
}

/** Lists the bundled synthetic solutions for a case, in their declared order. */
export function listSolutions(caseId: string): LoadedSolution[] {
  const dir = syntheticDir(caseId);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory())
    .map((name) => loadSolution(join(dir, name)))
    .filter((s) => s.solution.case === caseId)
    .sort((a, b) => a.solution.order - b.solution.order || a.solution.id.localeCompare(b.solution.id));
}

function insideWorkspace(workspaceDir: string, relPath: string): string {
  if (isAbsolute(relPath) || relPath.split(/[\\/]/).includes('..')) {
    throw inputError(`Synthetic solution path escapes the workspace: ${relPath}`);
  }
  const target = resolve(workspaceDir, relPath);
  const rel = relative(workspaceDir, target);
  if (rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) {
    throw inputError(`Synthetic solution path escapes the workspace: ${relPath}`);
  }
  return target;
}

/**
 * Applies a synthetic (hand-written) solution to a prepared run and marks the
 * trial as synthetic so it never mixes with real client results.
 */
export function applySolution(runDir: string, loaded: LoadedSolution): void {
  const trial = readTrial(runDir);
  if (trial.case.id !== loaded.solution.case) {
    throw inputError(`Solution ${loaded.solution.id} is for case ${loaded.solution.case}, but the run is for ${trial.case.id}.`);
  }
  const workspaceDir = join(runDir, 'workspace');
  const filesDir = join(loaded.dir, 'files');
  if (existsSync(filesDir)) {
    cpSync(filesDir, workspaceDir, { recursive: true, force: true });
  }
  for (const relPath of loaded.solution.delete) {
    rmSync(insideWorkspace(workspaceDir, relPath), { force: true });
  }
  trial.source = 'synthetic';
  trial.synthetic = { solution: loaded.solution.id, description: loaded.solution.description };
  writeTrial(runDir, trial);
}
