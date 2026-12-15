import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { evaluateRules, type RulesOutcome } from './checks.js';
import { inputError } from './errors.js';
import { TOOL } from './meta.js';
import { buildUnifiedDiff } from './patch.js';
import { buildManifest, diffManifests, type Changes, type Manifest } from './snapshot.js';
import { findCase, ruleLocations, rulesForCase } from './suite.js';
import { findRunDirs, readTrial, suiteForTrial, writeTrial, type TrialRecord } from './trial.js';
import { runVerifier, type FunctionalOutcome } from './verify.js';

export type Verdict = 'pass' | 'fail';

export interface ScoreRecord {
  schema: 'ruletrials/score@1';
  runId: string;
  scoredAt: string;
  client: string;
  source: 'real' | 'synthetic';
  model: string;
  clientVersion: string;
  suite: string;
  case: string;
  changes: Changes;
  functional: FunctionalOutcome;
  rules: RulesOutcome;
  /** pass only when the change works and no observable rule was broken. */
  verdict: Verdict;
  warnings: string[];
  notes: string[];
  tool: { name: string; version: string };
}

export interface ScoreOptions {
  model?: string;
  clientVersion?: string;
}

const NOTES = [
  'Functional and rule scores are independent: a change can work and still break a rule.',
  'Rule compliance is judged from the observable change only. ruletrials does not infer which instruction text the model read.',
];

/** Synthetic trials stay synthetic; every other scored trial is a real client run (or a control run). */
export function sourceOf(trial: TrialRecord): 'real' | 'synthetic' {
  return trial.source === 'synthetic' || trial.client === 'synthetic' ? 'synthetic' : 'real';
}

export async function scoreRun(runDir: string, options: ScoreOptions = {}): Promise<ScoreRecord> {
  const trial = readTrial(runDir);
  if (options.model !== undefined || options.clientVersion !== undefined) {
    if (options.model !== undefined) trial.model = options.model;
    if (options.clientVersion !== undefined) trial.clientVersion = options.clientVersion;
    writeTrial(runDir, trial);
  }
  const loaded = suiteForTrial(trial);
  const testCase = findCase(loaded, trial.case.id);
  const workspaceDir = join(runDir, 'workspace');
  const baselineDir = join(runDir, 'baseline');
  const baselineFile = join(runDir, 'baseline.json');
  if (!existsSync(workspaceDir) || !existsSync(baselineFile) || !existsSync(baselineDir)) {
    throw inputError(`Run ${trial.runId} is incomplete: workspace/, baseline/ or baseline.json is missing.`);
  }
  const warnings: string[] = [];
  if (loaded.sha256 !== trial.suite.sha256) {
    warnings.push('The suite file changed after this trial was prepared; scores use the current rules and verifiers.');
  }
  if (trial.ancestorInstructionFiles.length > 0) {
    warnings.push(
      `Instruction files exist above the workspace and some clients may load them: ${trial.ancestorInstructionFiles.join(', ')}`,
    );
  }
  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8')) as Manifest;
  const changes = diffManifests(baseline, buildManifest(workspaceDir));
  const functional = await runVerifier(join(loaded.dir, testCase.verify), workspaceDir, testCase.timeoutMs);
  const rules = evaluateRules(rulesForCase(loaded, testCase), (id) => ruleLocations(loaded.suite, id), {
    changes,
    workspaceDir,
    baselineDir,
    testCase,
  });
  const verdict: Verdict = functional.status === 'pass' && rules.status === 'pass' ? 'pass' : 'fail';
  const score: ScoreRecord = {
    schema: 'ruletrials/score@1',
    runId: trial.runId,
    scoredAt: new Date().toISOString(),
    client: trial.client,
    source: sourceOf(trial),
    model: trial.model,
    clientVersion: trial.clientVersion,
    suite: trial.suite.id,
    case: trial.case.id,
    changes,
    functional,
    rules,
    verdict,
    warnings,
    notes: NOTES,
    tool: { ...TOOL },
  };
  writeFileSync(join(runDir, 'score.json'), `${JSON.stringify(score, null, 2)}\n`);
  writeFileSync(join(runDir, 'changes.diff'), buildUnifiedDiff(baselineDir, workspaceDir, changes));
  return score;
}

/** Scores one run folder, or every run under a folder of runs. */
export async function scoreTarget(target: string, options: ScoreOptions = {}): Promise<{ dir: string; score: ScoreRecord }[]> {
  const dirs = findRunDirs(target);
  if (dirs.length === 0) throw inputError(`No runs found in ${target}.`, 'A run folder contains trial.json.');
  const results: { dir: string; score: ScoreRecord }[] = [];
  for (const dir of dirs) {
    results.push({ dir, score: await scoreRun(dir, options) });
  }
  return results;
}

export function displayPath(path: string, cwd: string = process.cwd()): string {
  const rel = relative(cwd, path);
  return rel && !rel.startsWith('..') ? rel : path;
}
