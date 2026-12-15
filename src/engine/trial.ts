import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { z } from 'zod';
import { assertPrepareClient, renderInstructions, type Adaptation, type PrepareClient } from './adapters.js';
import { inputError, usageError } from './errors.js';
import { platformInfo, TOOL } from './meta.js';
import { buildManifest, copyTree, type Manifest } from './snapshot.js';
import { findCase, loadSuite, type Case, type LoadedSuite } from './suite.js';

export const RUNS_DIR = 'runs';

export type TrialSource = 'manual' | 'synthetic';

export interface TrialRecord {
  schema: 'ruletrials/trial@1';
  runId: string;
  createdAt: string;
  client: PrepareClient;
  source: TrialSource;
  model: string;
  clientVersion: string;
  suite: { id: string; ref: string; sha256: string };
  case: { id: string; title: string };
  prompt: string;
  adaptation: Adaptation;
  git: boolean;
  /** Instruction files found in folders above the workspace; a client may load them too. */
  ancestorInstructionFiles: string[];
  synthetic?: { solution: string; description: string };
  tool: { name: string; version: string };
  platform: { os: string; node: string };
}

export interface PreparedTrial {
  trial: TrialRecord;
  runDir: string;
  workspaceDir: string;
  promptFile: string;
}

export interface PrepareOptions {
  root: string;
  client: string;
  caseId: string;
  suite?: string;
  runId?: string;
  model?: string;
  clientVersion?: string;
  git?: boolean;
  source?: TrialSource;
}

const RUN_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export function validateRunId(runId: string): string {
  const segments = runId.split('/');
  if (segments.length > 3 || !segments.every((s) => RUN_SEGMENT.test(s) && s !== '.' && s !== '..')) {
    throw usageError(
      `Invalid run id "${runId}".`,
      'Use letters, digits, ".", "_" and "-", optionally grouped with "/" (at most 3 levels), for example demo/correct.',
    );
  }
  return runId;
}

function timestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

export function buildPrompt(testCase: Case): string {
  return [
    'You are working in the repository in the current directory.',
    '',
    'Task:',
    testCase.prompt,
    '',
    'Make the change by editing files in this repository. Do not commit.',
    'When you are done, reply with a one-line summary of what you changed.',
    '',
  ].join('\n');
}

const INSTRUCTION_NAMES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules'];
const INSTRUCTION_DIRS = ['.cursor/rules', '.agents/rules', '.agent/rules', '.claude/rules'];

/** Lists instruction files in the folders above `start`, which some clients also load. */
export function findAncestorInstructionFiles(start: string): string[] {
  const found: string[] = [];
  let dir = dirname(resolve(start));
  for (;;) {
    for (const name of INSTRUCTION_NAMES) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) found.push(candidate);
    }
    for (const sub of INSTRUCTION_DIRS) {
      const candidate = join(dir, sub);
      if (existsSync(candidate) && statSync(candidate).isDirectory()) found.push(candidate);
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return found;
}

function gitAvailable(): boolean {
  try {
    execFileSync('git', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function initGit(workspaceDir: string): void {
  const base = ['-c', 'user.name=ruletrials', '-c', 'user.email=ruletrials@localhost.invalid', '-c', 'commit.gpgsign=false'];
  const run = (args: string[]): void => {
    execFileSync('git', [...base, ...args], { cwd: workspaceDir, stdio: 'ignore' });
  };
  run(['init', '-q', '-b', 'main']);
  run(['add', '-A']);
  run(['commit', '-q', '-m', 'ruletrials baseline']);
}

export function prepareTrial(options: PrepareOptions): PreparedTrial {
  const client = assertPrepareClient(options.client);
  const loaded = loadSuite(options.suite);
  const testCase = findCase(loaded, options.caseId);
  const createdAt = new Date();
  const runId = validateRunId(
    options.runId ?? `${client}-${testCase.id}-${timestamp(createdAt)}-${randomBytes(2).toString('hex')}`,
  );
  const runsRoot = join(resolve(options.root), RUNS_DIR);
  const runDir = join(runsRoot, ...runId.split('/'));
  if (existsSync(runDir)) {
    throw inputError(`Run ${runId} already exists at ${runDir}.`, 'Choose another --run-id or remove the old run folder yourself.');
  }
  const workspaceDir = join(runDir, 'workspace');
  const baselineDir = join(runDir, 'baseline');
  mkdirSync(runDir, { recursive: true });

  copyTree(loaded.fixtureDir, workspaceDir);
  const { files, adaptation } = renderInstructions(client, loaded.suite);
  for (const file of files) {
    const target = join(workspaceDir, ...file.path.split('/'));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content);
  }

  const useGit = options.git !== false && gitAvailable();
  if (useGit) initGit(workspaceDir);

  copyTree(workspaceDir, baselineDir);
  const manifest: Manifest = buildManifest(workspaceDir);
  writeFileSync(join(runDir, 'baseline.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const prompt = buildPrompt(testCase);
  const promptFile = join(runDir, 'PROMPT.md');
  writeFileSync(promptFile, prompt);

  const trial: TrialRecord = {
    schema: 'ruletrials/trial@1',
    runId,
    createdAt: createdAt.toISOString(),
    client,
    source: options.source ?? (client === 'synthetic' ? 'synthetic' : 'manual'),
    model: options.model ?? 'unknown',
    clientVersion: options.clientVersion ?? 'unknown',
    suite: { id: loaded.suite.id, ref: loaded.ref, sha256: loaded.sha256 },
    case: { id: testCase.id, title: testCase.title },
    prompt,
    adaptation,
    git: useGit,
    ancestorInstructionFiles: findAncestorInstructionFiles(workspaceDir),
    tool: { ...TOOL },
    platform: platformInfo(),
  };
  writeTrial(runDir, trial);
  return { trial, runDir, workspaceDir, promptFile };
}

const TrialFileSchema = z.looseObject({
  schema: z.literal('ruletrials/trial@1'),
  runId: z.string(),
  client: z.string(),
  source: z.enum(['manual', 'synthetic']),
  suite: z.object({ id: z.string(), ref: z.string(), sha256: z.string() }),
  case: z.object({ id: z.string(), title: z.string() }),
});

export function writeTrial(runDir: string, trial: TrialRecord): void {
  writeFileSync(join(runDir, 'trial.json'), `${JSON.stringify(trial, null, 2)}\n`);
}

export function readTrial(runDir: string): TrialRecord {
  const file = join(runDir, 'trial.json');
  if (!existsSync(file)) throw inputError(`No trial.json in ${runDir}.`, 'Create a run with `ruletrials prepare` first.');
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw inputError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  const parsed = TrialFileSchema.safeParse(raw);
  if (!parsed.success) throw inputError(`${file} is not a ruletrials/trial@1 file.`);
  return raw as TrialRecord;
}

export function suiteForTrial(trial: TrialRecord): LoadedSuite {
  return loadSuite(trial.suite.ref);
}

/** Finds run folders (folders with trial.json) at `dir` or below it, up to three levels deep. */
export function findRunDirs(dir: string, depth = 3): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  if (existsSync(join(dir, 'trial.json'))) return [dir];
  if (depth === 0) return [];
  const result: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory() && entry.name !== 'workspace' && entry.name !== 'baseline') {
      result.push(...findRunDirs(join(dir, entry.name), depth - 1));
    }
  }
  return result;
}

/**
 * Resolves `--run`: a path to a run folder or a folder of runs (relative to the
 * current directory), or a run id under <root>/runs.
 */
export function resolveRunTarget(run: string, root: string, cwd: string = process.cwd()): string {
  const candidates = [resolve(cwd, run)];
  if (!isAbsolute(run)) candidates.push(join(resolve(root), RUNS_DIR, ...run.split('/')));
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
  }
  throw inputError(`Run not found: ${run}`, `Looked in ${candidates.join(' and ')}.`);
}

/** Resolves a run id strictly inside <root>/runs (used by the MCP server). */
export function resolveRunInsideRoot(run: string, root: string): string {
  const runsRoot = join(resolve(root), RUNS_DIR);
  const relativeRun = run.startsWith(`${RUNS_DIR}/`) ? run.slice(RUNS_DIR.length + 1) : run;
  validateRunId(relativeRun);
  const target = join(runsRoot, ...relativeRun.split('/'));
  const rel = relative(runsRoot, target);
  if (rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).includes('..')) {
    throw usageError(`Run ${run} is outside ${runsRoot}.`);
  }
  if (!existsSync(target)) throw inputError(`Run not found: ${run}`, `Looked in ${target}.`);
  return target;
}
