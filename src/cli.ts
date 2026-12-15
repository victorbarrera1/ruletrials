#!/usr/bin/env node
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, type ParseArgsConfig } from 'node:util';
import { CLIENTS, PREPARE_CLIENTS, assertPrepareClient, renderInstructions } from './engine/adapters.js';
import { runDemo } from './engine/demo.js';
import { EXIT, RuleTrialsError, exitCodeFor, usageError } from './engine/errors.js';
import { TOOL } from './engine/meta.js';
import { buildReport, exportRecords, importRecords, loadRecords } from './engine/report.js';
import { displayPath, scoreTarget } from './engine/score.js';
import { loadSuite, rulesForCase } from './engine/suite.js';
import { prepareTrial, resolveRunTarget } from './engine/trial.js';
import { demoHuman, reportCsv, reportHuman, reportMarkdown, scoreHuman } from './output.js';

type Format = 'human' | 'json';

export interface CliIO {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

const HELP = `ruletrials ${TOOL.version}
Measure, separately, whether a coding agent's change works and whether it
followed the repository's observable instructions.

Usage
  ruletrials <command> [options]

Commands
  prepare   Create a disposable copy for one client and case, plus the exact prompt
            --client <${PREPARE_CLIENTS.join('|')}>  --case <id>
            [--suite <id|path>] [--run-id <id>] [--model <name>]
            [--client-version <v>] [--no-git]
  score     Score a prepared run, or every run under a folder
            --run <path>  (or a positional path)  [--model] [--client-version] [--exit-zero]
  report    Matrix of runs and imported results, real and synthetic kept apart
            [--format human|json|markdown|csv]
  import    Add a results file (ruletrials/results@1 or report@1)   <file>
  export    Print scored local runs as a results file   [--out <file>]
  cases     List the cases of a suite   [--suite <id|path>]
  clients   Show where each client's rules are written and its MCP config file
  demo      Score the bundled synthetic solutions (no agent is run)   [--case <id>]
  mcp       Start the MCP server on stdio (same as ruletrials-mcp)   [--root <dir>]
  help      Show this help

Common options
  --root <dir>      Folder that holds runs/ and results/ (default: $RULETRIALS_ROOT or cwd)
  --format <f>      human (default) or json; report also accepts markdown and csv
  -h, --help        Show help        -v, --version   Show version

Exit codes
  0 success (score: every run passed both scores; demo: every expectation met)
  1 a trial did not pass, or the demo missed an expectation
  2 usage error   3 input error (missing run, invalid suite or file)   4 internal error

Examples
  ruletrials prepare --client codex --case nested-create
  ruletrials score --run runs/demo
  ruletrials report --format json
`;

const COMMON = {
  root: { type: 'string' },
  format: { type: 'string' },
  help: { type: 'boolean', short: 'h' },
} as const satisfies NonNullable<ParseArgsConfig['options']>;

const OPTIONS = {
  prepare: { ...COMMON, client: { type: 'string' }, case: { type: 'string' }, suite: { type: 'string' }, 'run-id': { type: 'string' }, model: { type: 'string' }, 'client-version': { type: 'string' }, 'no-git': { type: 'boolean' } },
  score: { ...COMMON, run: { type: 'string' }, model: { type: 'string' }, 'client-version': { type: 'string' }, 'exit-zero': { type: 'boolean' } },
  report: { ...COMMON },
  import: { ...COMMON },
  export: { ...COMMON, out: { type: 'string' } },
  cases: { ...COMMON, suite: { type: 'string' } },
  clients: { ...COMMON },
  demo: { ...COMMON, case: { type: 'string' } },
} as const satisfies Record<string, NonNullable<ParseArgsConfig['options']>>;

type Command = keyof typeof OPTIONS;

function isCommand(value: string): value is Command {
  return Object.hasOwn(OPTIONS, value);
}

function wantsJson(argv: string[]): boolean {
  const i = argv.indexOf('--format');
  return argv.includes('--format=json') || (i >= 0 && argv[i + 1] === 'json');
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function requireString(values: Record<string, unknown>, name: string, command: string): string {
  const v = values[name];
  if (typeof v !== 'string' || v.length === 0) {
    throw usageError(`${command}: --${name} is required.`, `Run "ruletrials help" for usage.`);
  }
  return v;
}

function optString(values: Record<string, unknown>, name: string): string | undefined {
  const v = values[name];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

function formatOf(values: Record<string, unknown>, allowed: string[] = ['human', 'json']): string {
  const f = optString(values, 'format') ?? 'human';
  if (!allowed.includes(f)) throw usageError(`Unknown --format "${f}". Use one of: ${allowed.join(', ')}.`);
  return f;
}

export async function runCli(argv: string[], io: CliIO): Promise<number> {
  const asJson = wantsJson(argv);
  try {
    const [first, ...rest] = argv;
    if (first === undefined || first === 'help' || first === '--help' || first === '-h') {
      io.stdout(HELP);
      return first === undefined ? EXIT.USAGE : EXIT.OK;
    }
    if (first === '--version' || first === '-v' || first === 'version') {
      io.stdout(asJson ? json({ schema: 'ruletrials/version@1', ...TOOL }) : `${TOOL.version}\n`);
      return EXIT.OK;
    }
    if (first === 'mcp') {
      const { startServer } = await import('./mcp/server.js');
      const rootIndex = rest.indexOf('--root');
      const rootArg = rootIndex >= 0 ? rest[rootIndex + 1] : undefined;
      await startServer({ root: resolve(io.cwd, rootArg ?? io.env.RULETRIALS_ROOT ?? '.') });
      return -1; // keep running: the stdio transport owns the process from here
    }
    if (!isCommand(first)) throw usageError(`Unknown command "${first}".`, 'Run "ruletrials help" to list commands.');

    let parsed;
    try {
      parsed = parseArgs({ args: rest, options: OPTIONS[first], allowPositionals: true, strict: true });
    } catch (error) {
      throw usageError(`${first}: ${(error as Error).message}`, `Run "ruletrials help" for usage.`);
    }
    const values = parsed.values as Record<string, unknown>;
    const positionals = parsed.positionals;
    if (values.help) {
      io.stdout(HELP);
      return EXIT.OK;
    }
    const root = resolve(io.cwd, optString(values, 'root') ?? io.env.RULETRIALS_ROOT ?? '.');
    return await COMMANDS[first]({ values, positionals, root, io, format: first === 'report' ? 'human' : (formatOf(values) as Format) });
  } catch (error) {
    const code = exitCodeFor(error);
    const message = error instanceof Error ? error.message : String(error);
    const hint = error instanceof RuleTrialsError ? error.hint : undefined;
    const kind = error instanceof RuleTrialsError ? error.kind : 'internal';
    if (asJson) {
      io.stdout(json({ schema: 'ruletrials/error@1', error: { kind, message, ...(hint ? { hint } : {}), exitCode: code } }));
    } else {
      io.stderr(`ruletrials: ${message}\n${hint ? `hint: ${hint}\n` : ''}`);
      if (code === EXIT.INTERNAL && error instanceof Error && error.stack) io.stderr(`${error.stack}\n`);
    }
    return code;
  }
}

interface Ctx {
  values: Record<string, unknown>;
  positionals: string[];
  root: string;
  io: CliIO;
  format: Format;
}

function noPositionals(ctx: Ctx, command: string): void {
  if (ctx.positionals.length > 0) throw usageError(`${command}: unexpected argument "${ctx.positionals[0]}".`);
}

const COMMANDS: Record<Command, (ctx: Ctx) => Promise<number>> = {
  async prepare(ctx) {
    noPositionals(ctx, 'prepare');
    const client = assertPrepareClient(requireString(ctx.values, 'client', 'prepare'));
    const caseId = requireString(ctx.values, 'case', 'prepare');
    const prepared = prepareTrial({
      root: ctx.root,
      client,
      caseId,
      suite: optString(ctx.values, 'suite'),
      runId: optString(ctx.values, 'run-id'),
      model: optString(ctx.values, 'model'),
      clientVersion: optString(ctx.values, 'client-version'),
      git: ctx.values['no-git'] !== true,
    });
    const cwd = ctx.io.cwd;
    if (ctx.format === 'json') {
      ctx.io.stdout(
        json({
          schema: 'ruletrials/prepare@1',
          runDir: prepared.runDir,
          workspace: prepared.workspaceDir,
          promptFile: prepared.promptFile,
          trial: prepared.trial,
        }),
      );
    } else {
      const t = prepared.trial;
      const lines = [
        `Prepared run ${t.runId} for client ${t.client}, case ${t.case.id}.`,
        `  workspace  ${displayPath(prepared.workspaceDir, cwd)}`,
        `  prompt     ${displayPath(prepared.promptFile, cwd)}`,
        '  instruction files written:',
        ...(t.adaptation.files.length ? t.adaptation.files.map((f) => `    ${f.path}  (${f.activation})`) : ['    (none: control run)']),
        ...t.adaptation.notes.map((n) => `  note: ${n}`),
        ...(t.ancestorInstructionFiles.length
          ? [`  warning: instruction files exist above the workspace and a client may load them: ${t.ancestorInstructionFiles.join(', ')}`]
          : []),
        '',
        'Next: open the workspace in the client, paste the prompt, let it finish, then run',
        `  ruletrials score --run ${displayPath(prepared.runDir, cwd)}`,
      ];
      ctx.io.stdout(`${lines.join('\n')}\n`);
    }
    return EXIT.OK;
  },

  async score(ctx) {
    if (ctx.positionals.length > 1) throw usageError(`score: expected one run path, got ${ctx.positionals.length}.`);
    const run = optString(ctx.values, 'run') ?? ctx.positionals[0];
    if (!run) throw usageError('score: --run is required.', 'Example: ruletrials score --run runs/demo');
    const target = resolveRunTarget(run, ctx.root, ctx.io.cwd);
    const results = await scoreTarget(target, {
      model: optString(ctx.values, 'model'),
      clientVersion: optString(ctx.values, 'client-version'),
    });
    const allPass = results.every((r) => r.score.verdict === 'pass');
    if (ctx.format === 'json') {
      ctx.io.stdout(json({ schema: 'ruletrials/score-result@1', runs: results.map((r) => ({ runDir: r.dir, score: r.score })) }));
    } else {
      ctx.io.stdout(`${results.map((r) => scoreHuman(r.score, displayPath(r.dir, ctx.io.cwd))).join('\n\n')}\n`);
      if (results.length > 1) {
        const passed = results.filter((r) => r.score.verdict === 'pass').length;
        ctx.io.stdout(`\n${passed}/${results.length} runs passed both scores.\n`);
      }
    }
    return allPass || ctx.values['exit-zero'] === true ? EXIT.OK : EXIT.TRIAL_FAILED;
  },

  async report(ctx) {
    noPositionals(ctx, 'report');
    const format = formatOf(ctx.values, ['human', 'json', 'table', 'markdown', 'csv']);
    const report = buildReport(loadRecords(ctx.root));
    const out =
      format === 'json'
        ? json(report)
        : format === 'markdown'
          ? `${reportMarkdown(report)}\n`
          : format === 'csv'
            ? `${reportCsv(report)}\n`
            : `${reportHuman(report)}\n`;
    ctx.io.stdout(out);
    return EXIT.OK;
  },

  async import(ctx) {
    if (ctx.positionals.length !== 1) throw usageError('import: give exactly one results file.', 'Example: ruletrials import shared-results.json');
    const result = importRecords(ctx.root, resolve(ctx.io.cwd, ctx.positionals[0] as string));
    if (ctx.format === 'json') ctx.io.stdout(json({ schema: 'ruletrials/import@1', ...result }));
    else if (result.duplicate) ctx.io.stdout(`Already imported: ${displayPath(result.stored, ctx.io.cwd)} (nothing added).\n`);
    else ctx.io.stdout(`Imported ${result.imported} record(s) into ${displayPath(result.stored, ctx.io.cwd)}.\n`);
    return EXIT.OK;
  },

  async export(ctx) {
    noPositionals(ctx, 'export');
    const data = exportRecords(ctx.root);
    const out = optString(ctx.values, 'out');
    if (out) {
      const path = resolve(ctx.io.cwd, out);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, json(data));
      if (ctx.format === 'json') ctx.io.stdout(json({ schema: 'ruletrials/export@1', file: path, records: data.records.length }));
      else ctx.io.stdout(`Exported ${data.records.length} record(s) to ${displayPath(path, ctx.io.cwd)}.\n`);
    } else {
      ctx.io.stdout(json(data));
    }
    return EXIT.OK;
  },

  async cases(ctx) {
    noPositionals(ctx, 'cases');
    const loaded = loadSuite(optString(ctx.values, 'suite'), ctx.io.cwd);
    const cases = loaded.suite.cases.map((c) => ({
      id: c.id,
      title: c.title,
      scope: c.scope,
      rules: rulesForCase(loaded, c).map((r) => r.id),
    }));
    if (ctx.format === 'json') {
      ctx.io.stdout(json({ schema: 'ruletrials/cases@1', suite: { id: loaded.suite.id, ref: loaded.ref }, cases }));
    } else {
      ctx.io.stdout(`Suite ${loaded.suite.id}: ${loaded.suite.title}\n\n`);
      ctx.io.stdout(`${cases.map((c) => `  ${c.id.padEnd(16)} ${c.title}\n${' '.repeat(19)}scope ${c.scope.join(', ')}; rules ${c.rules.join(', ')}`).join('\n')}\n`);
    }
    return EXIT.OK;
  },

  async clients(ctx) {
    noPositionals(ctx, 'clients');
    const loaded = loadSuite(undefined, ctx.io.cwd);
    const mcpConfig: Record<string, string> = {
      'claude-code': '.mcp.json',
      codex: '.codex/config.toml',
      cursor: '.cursor/mcp.json',
      antigravity: '.agents/mcp_config.json',
    };
    const clients = PREPARE_CLIENTS.map((client) => {
      const { adaptation } = renderInstructions(client, loaded.suite);
      return {
        id: client,
        evaluated: (CLIENTS as readonly string[]).includes(client),
        ruleFiles: adaptation.files.map((f) => ({ path: f.path, activation: f.activation })),
        mcpConfig: mcpConfig[client] ?? null,
        notes: adaptation.notes,
        sources: adaptation.sources,
      };
    });
    if (ctx.format === 'json') {
      ctx.io.stdout(json({ schema: 'ruletrials/clients@1', suite: loaded.suite.id, clients }));
    } else {
      for (const c of clients) {
        ctx.io.stdout(`${c.id}${c.evaluated ? '' : '  (helper client)'}\n`);
        for (const f of c.ruleFiles) ctx.io.stdout(`  rules  ${f.path}  (${f.activation})\n`);
        if (c.ruleFiles.length === 0) ctx.io.stdout('  rules  none\n');
        if (c.mcpConfig) ctx.io.stdout(`  mcp    ${c.mcpConfig}\n`);
        for (const n of c.notes) ctx.io.stdout(`  note   ${n}\n`);
      }
    }
    return EXIT.OK;
  },

  async demo(ctx) {
    noPositionals(ctx, 'demo');
    const result = await runDemo({ root: ctx.root, caseId: optString(ctx.values, 'case') });
    ctx.io.stdout(ctx.format === 'json' ? json(result) : `${demoHuman(result)}\n`);
    return result.ok ? EXIT.OK : EXIT.TRIAL_FAILED;
  },
};

function isMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const code = await runCli(process.argv.slice(2), {
    stdout: (t) => process.stdout.write(t),
    stderr: (t) => process.stderr.write(t),
    cwd: process.cwd(),
    env: process.env,
  });
  if (code >= 0) process.exitCode = code;
}
