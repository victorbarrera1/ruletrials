#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PREPARE_CLIENTS } from '../engine/adapters.js';
import { RuleTrialsError } from '../engine/errors.js';
import { TOOL } from '../engine/meta.js';
import { buildReport, loadRecords } from '../engine/report.js';
import { scoreTarget } from '../engine/score.js';
import { loadSuite, rulesForCase } from '../engine/suite.js';
import { prepareTrial, resolveRunInsideRoot } from '../engine/trial.js';

/** All logging goes to stderr: stdout carries the MCP protocol only. */
function log(message: string): void {
  process.stderr.write(`[ruletrials-mcp] ${message}\n`);
}

function ok(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data };
}

function fail(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : String(error);
  const hint = error instanceof RuleTrialsError ? error.hint : undefined;
  if (!(error instanceof RuleTrialsError)) log(`internal error: ${error instanceof Error ? (error.stack ?? message) : message}`);
  return { isError: true, content: [{ type: 'text', text: hint ? `${message}\nhint: ${hint}` : message }] };
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export function createServer(options: { root: string }): McpServer {
  const root = resolve(options.root);
  const rel = (p: string) => relative(root, p).split('\\').join('/');
  const server = new McpServer({ name: TOOL.name, version: TOOL.version });

  server.registerTool(
    'list_cases',
    {
      title: 'List RuleTrials cases',
      description: 'Lists the cases of a suite (default: the bundled acme-monorepo) with their scope and the rules each case checks.',
      inputSchema: { suite: z.string().regex(SAFE_ID).optional().describe('Bundled suite id. Default: acme-monorepo.') },
      annotations: { readOnlyHint: true },
    },
    async ({ suite }) => {
      try {
        const loaded = loadSuite(suite ? `bundled:${suite}` : undefined, root);
        return ok({
          schema: 'ruletrials/cases@1',
          suite: loaded.suite.id,
          cases: loaded.suite.cases.map((c) => ({ id: c.id, title: c.title, scope: c.scope, rules: rulesForCase(loaded, c).map((r) => r.id) })),
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'prepare_trial',
    {
      title: 'Prepare a RuleTrials run',
      description:
        "Creates a disposable copy of the suite's repository with the rules written where the chosen client reads them, and returns the exact prompt to give the agent. Runs are created under <root>/runs.",
      inputSchema: {
        client: z.enum(PREPARE_CLIENTS).describe('Client whose rule layout to use. "control" writes no rules.'),
        case: z.string().regex(SAFE_ID).describe('Case id, for example nested-create.'),
        suite: z.string().regex(SAFE_ID).optional().describe('Bundled suite id. Default: acme-monorepo.'),
        runId: z
          .string()
          .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,80}){0,2}$/)
          .optional()
          .describe('Run id under runs/. Default: generated.'),
        model: z.string().max(120).optional().describe('Model name, if known. Not inferred.'),
        clientVersion: z.string().max(60).optional().describe('Client version, if known. Not inferred.'),
      },
    },
    async (args) => {
      try {
        const prepared = prepareTrial({
          root,
          client: args.client,
          caseId: args.case,
          suite: args.suite ? `bundled:${args.suite}` : undefined,
          runId: args.runId,
          model: args.model,
          clientVersion: args.clientVersion,
        });
        log(`prepared ${prepared.trial.runId}`);
        return ok({
          schema: 'ruletrials/prepare@1',
          run: rel(prepared.runDir),
          workspace: prepared.workspaceDir,
          prompt: prepared.trial.prompt,
          instructionFiles: prepared.trial.adaptation.files.map((f) => ({ path: f.path, activation: f.activation })),
          notes: prepared.trial.adaptation.notes,
          ancestorInstructionFiles: prepared.trial.ancestorInstructionFiles,
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'score_trial',
    {
      title: 'Score a RuleTrials run',
      description:
        'Scores a prepared run (or every run in a folder under runs/): functional checks and observable-rule compliance, reported separately. Only paths inside <root>/runs are accepted.',
      inputSchema: {
        run: z.string().min(1).max(250).describe('Run id or folder under runs/, for example demo/correct or runs/demo.'),
      },
    },
    async ({ run }) => {
      try {
        const target = resolveRunInsideRoot(run, root);
        const results = await scoreTarget(target);
        log(`scored ${results.length} run(s) under ${rel(target)}`);
        return ok({
          schema: 'ruletrials/score-summary@1',
          runs: results.map(({ dir, score }) => ({
            run: rel(dir),
            source: score.source,
            client: score.client,
            case: score.case,
            functional: { status: score.functional.status, passed: score.functional.passed, total: score.functional.total },
            rules: {
              status: score.rules.status,
              passed: score.rules.passed,
              failed: score.rules.failed,
              skipped: score.rules.skipped,
              failedRules: score.rules.results.filter((r) => r.status === 'fail').map((r) => ({ rule: r.ruleId, violations: r.violations })),
            },
            verdict: score.verdict,
            changes: score.changes,
            warnings: score.warnings,
          })),
        });
      } catch (error) {
        return fail(error);
      }
    },
  );

  server.registerTool(
    'get_report',
    {
      title: 'RuleTrials results matrix',
      description: 'Returns the results matrix for runs and imported results under the root. Real and synthetic rows are kept apart; clients without real runs show no_data.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      try {
        const report = buildReport(loadRecords(root));
        return ok({ schema: report.schema, matrix: report.matrix, coverage: report.coverage, notes: report.notes });
      } catch (error) {
        return fail(error);
      }
    },
  );

  return server;
}

export async function startServer(options: { root: string }): Promise<McpServer> {
  const server = createServer(options);
  await server.connect(new StdioServerTransport());
  log(`ruletrials ${TOOL.version} ready on stdio, root ${resolve(options.root)}`);
  return server;
}

function rootFromArgs(argv: string[]): string | undefined {
  const i = argv.indexOf('--root');
  if (i >= 0) return argv[i + 1];
  const eq = argv.find((a) => a.startsWith('--root='));
  return eq ? eq.slice('--root='.length) : undefined;
}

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
  const root = rootFromArgs(process.argv.slice(2)) ?? process.env.RULETRIALS_ROOT ?? process.cwd();
  startServer({ root }).catch((error: unknown) => {
    log(`failed to start: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(4);
  });
}
