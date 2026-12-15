import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { CLIENTS } from './adapters.js';
import { inputError } from './errors.js';
import { TOOL } from './meta.js';
import type { ScoreRecord } from './score.js';
import { findRunDirs, RUNS_DIR } from './trial.js';

export const RESULTS_DIR = 'results';

export const RunRecordSchema = z.strictObject({
  id: z.string().min(1).max(200),
  source: z.enum(['real', 'synthetic']),
  client: z.string().min(1).max(60),
  model: z.string().min(1).max(120).default('unknown'),
  clientVersion: z.string().min(1).max(60).default('unknown'),
  date: z.iso.datetime({ offset: true }),
  suite: z.string().min(1).max(80),
  case: z.string().min(1).max(80),
  functional: z.enum(['pass', 'fail', 'error']),
  rules: z.enum(['pass', 'fail', 'no_changes']),
  origin: z.enum(['run', 'import']).default('import'),
  evidence: z.string().max(500).optional(),
});

export type RunRecord = z.infer<typeof RunRecordSchema>;

const ResultsFileSchema = z.object({
  schema: z.literal('ruletrials/results@1'),
  records: z.array(RunRecordSchema),
});

const ReportFileSchema = z.object({
  schema: z.literal('ruletrials/report@1'),
  records: z.array(RunRecordSchema),
});

export interface MatrixRow {
  source: 'real' | 'synthetic';
  client: string;
  model: string;
  clientVersion: string;
  suite: string;
  case: string;
  repetitions: number;
  functionalPasses: number;
  rulePasses: number;
  bothPasses: number;
  firstDate: string;
  lastDate: string;
}

export interface CoverageRow {
  client: string;
  realRuns: number;
  status: 'has_data' | 'no_data';
}

export interface Report {
  schema: 'ruletrials/report@1';
  generatedAt: string;
  tool: { name: string; version: string };
  matrix: MatrixRow[];
  coverage: CoverageRow[];
  records: RunRecord[];
  notes: string[];
}

export function recordFromScore(score: ScoreRecord): RunRecord {
  return {
    id: score.runId,
    source: score.source,
    client: score.client,
    model: score.model,
    clientVersion: score.clientVersion,
    date: score.scoredAt,
    suite: score.suite,
    case: score.case,
    functional: score.functional.status,
    rules: score.rules.status,
    origin: 'run',
  };
}

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw inputError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
}

/** Loads scored local runs and imported records. */
export function loadRecords(root: string): RunRecord[] {
  const records: RunRecord[] = [];
  for (const dir of findRunDirs(join(resolve(root), RUNS_DIR))) {
    const file = join(dir, 'score.json');
    if (existsSync(file)) records.push(recordFromScore(readJson(file) as ScoreRecord));
  }
  const resultsDir = join(resolve(root), RESULTS_DIR);
  if (existsSync(resultsDir)) {
    for (const name of readdirSync(resultsDir).filter((n) => n.endsWith('.json')).sort()) {
      const parsed = ResultsFileSchema.safeParse(readJson(join(resultsDir, name)));
      if (!parsed.success) throw inputError(`${join(resultsDir, name)} is not a valid ruletrials/results@1 file.`);
      records.push(...parsed.data.records.map((r) => ({ ...r, origin: 'import' as const })));
    }
  }
  return records;
}

export function buildReport(records: RunRecord[]): Report {
  const groups = new Map<string, MatrixRow>();
  for (const r of records) {
    const key = [r.source, r.client, r.model, r.clientVersion, r.suite, r.case].join('\u0000');
    let row = groups.get(key);
    if (!row) {
      row = {
        source: r.source,
        client: r.client,
        model: r.model,
        clientVersion: r.clientVersion,
        suite: r.suite,
        case: r.case,
        repetitions: 0,
        functionalPasses: 0,
        rulePasses: 0,
        bothPasses: 0,
        firstDate: r.date,
        lastDate: r.date,
      };
      groups.set(key, row);
    }
    row.repetitions += 1;
    if (r.functional === 'pass') row.functionalPasses += 1;
    if (r.rules === 'pass') row.rulePasses += 1;
    if (r.functional === 'pass' && r.rules === 'pass') row.bothPasses += 1;
    if (r.date < row.firstDate) row.firstDate = r.date;
    if (r.date > row.lastDate) row.lastDate = r.date;
  }
  const matrix = [...groups.values()].sort(
    (a, b) =>
      a.source.localeCompare(b.source) ||
      a.client.localeCompare(b.client) ||
      a.model.localeCompare(b.model) ||
      a.clientVersion.localeCompare(b.clientVersion) ||
      a.suite.localeCompare(b.suite) ||
      a.case.localeCompare(b.case),
  );
  const coverage: CoverageRow[] = CLIENTS.map((client) => {
    const realRuns = records.filter((r) => r.source === 'real' && r.client === client).length;
    return { client, realRuns, status: realRuns > 0 ? 'has_data' : 'no_data' };
  });
  return {
    schema: 'ruletrials/report@1',
    generatedAt: new Date().toISOString(),
    tool: { ...TOOL },
    matrix,
    coverage,
    records: [...records].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    notes: [
      'Synthetic rows come from hand-written changes, never from an agent. Keep them apart from real rows.',
      'A client with no real runs has no data. ruletrials does not estimate results for it.',
    ],
  };
}

/** Imports records from a ruletrials/results@1 or ruletrials/report@1 file into <root>/results. */
export function importRecords(root: string, file: string): { imported: number; stored: string; duplicate: boolean } {
  const path = resolve(file);
  if (!existsSync(path)) throw inputError(`Import file not found: ${path}`);
  const text = readFileSync(path, 'utf8');
  const raw = readJson(path);
  const parsed = ResultsFileSchema.safeParse(raw);
  const report = parsed.success ? undefined : ReportFileSchema.safeParse(raw);
  let records: RunRecord[];
  if (parsed.success) records = parsed.data.records;
  else if (report?.success) records = report.data.records;
  else {
    const error = report && !report.success ? report.error : parsed.error;
    throw inputError(`Cannot import ${path}:\n${z.prettifyError(error)}`, 'See docs/SCHEMA.md, section "Results file".');
  }
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 12);
  const resultsDir = join(resolve(root), RESULTS_DIR);
  mkdirSync(resultsDir, { recursive: true });
  const name = `${basename(path, '.json').replace(/[^A-Za-z0-9._-]/g, '_')}-${hash}.json`;
  const stored = join(resultsDir, name);
  if (existsSync(stored)) return { imported: 0, stored, duplicate: true };
  const out = { schema: 'ruletrials/results@1', records: records.map((r) => ({ ...r, origin: 'import' })) };
  writeFileSync(stored, `${JSON.stringify(out, null, 2)}\n`);
  return { imported: records.length, stored, duplicate: false };
}

/** Exports scored local runs (not imported ones) as a shareable results file. */
export function exportRecords(root: string): { schema: 'ruletrials/results@1'; records: RunRecord[] } {
  return { schema: 'ruletrials/results@1', records: loadRecords(root).filter((r) => r.origin === 'run') };
}
