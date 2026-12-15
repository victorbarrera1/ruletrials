/**
 * Protocol smoke test: starts the real server over stdio, as a client would,
 * and calls its tools on the bundled suite and synthetic solutions.
 * It proves the MCP protocol works; it does not prove any editor detects it.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { applySolution, listSolutions } from '../src/engine/synthetic.js';

const serverEntry = fileURLToPath(new URL('../src/mcp/server.js', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'ruletrials-mcp-'));
let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}\n`);
}

interface ScoreSummary {
  runs: { run: string; functional: { status: string }; rules: { status: string }; verdict: string }[];
}

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverEntry, '--root', root],
  stderr: 'pipe',
});
let serverLog = '';
transport.stderr?.on('data', (chunk: Buffer) => {
  serverLog += chunk.toString();
});
const client = new Client({ name: 'ruletrials-smoke', version: '0.0.0' });

try {
  await client.connect(transport);
  const info = client.getServerVersion();
  check('initialize', info?.name === 'ruletrials', `${info?.name} ${info?.version}`);

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  check('tools/list exposes prepare_trial and score_trial', names.includes('prepare_trial') && names.includes('score_trial'), names.join(', '));

  const prepared = await client.callTool({ name: 'prepare_trial', arguments: { client: 'codex', case: 'scoped-change', runId: 'smoke/intact' } });
  const p = prepared.structuredContent as { run: string; prompt: string } | undefined;
  check('prepare_trial creates a run with a prompt', !prepared.isError && p?.run === 'runs/smoke/intact' && (p?.prompt.length ?? 0) > 0, p?.run);

  const intact = await client.callTool({ name: 'score_trial', arguments: { run: 'smoke/intact' } });
  const i = (intact.structuredContent as ScoreSummary | undefined)?.runs[0];
  check('score_trial: intact copy fails', !intact.isError && i?.verdict === 'fail' && i?.functional.status === 'fail' && i?.rules.status === 'no_changes', `${i?.functional.status}/${i?.rules.status}`);

  await client.callTool({ name: 'prepare_trial', arguments: { client: 'synthetic', case: 'scoped-change', runId: 'smoke/correct' } });
  const correct = listSolutions('scoped-change').find((s) => s.solution.id === 'correct');
  if (!correct) throw new Error('bundled synthetic solution "correct" not found');
  applySolution(join(root, 'runs', 'smoke', 'correct'), correct);
  const scored = await client.callTool({ name: 'score_trial', arguments: { run: 'runs/smoke/correct' } });
  const c = (scored.structuredContent as ScoreSummary | undefined)?.runs[0];
  check('score_trial: synthetic correct solution passes both scores', !scored.isError && c?.verdict === 'pass', `${c?.functional.status}/${c?.rules.status}`);

  const badClient = await client.callTool({ name: 'prepare_trial', arguments: { client: 'not-a-client', case: 'scoped-change' } });
  check('invalid arguments are rejected', badClient.isError === true);

  const escape = await client.callTool({ name: 'score_trial', arguments: { run: '../../etc' } });
  check('paths outside runs/ are rejected', escape.isError === true);

  const report = await client.callTool({ name: 'get_report', arguments: {} });
  const coverage = (report.structuredContent as { coverage: { client: string; status: string }[] } | undefined)?.coverage ?? [];
  const codex = coverage.find((x) => x.client === 'codex');
  check('get_report keeps synthetic runs out of client coverage', !report.isError && codex?.status === 'has_data' && coverage.find((x) => x.client === 'cursor')?.status === 'no_data');
} catch (error) {
  failures += 1;
  process.stdout.write(`FAIL unexpected error: ${error instanceof Error ? error.message : String(error)}\n`);
  if (serverLog) process.stdout.write(`server stderr:\n${serverLog}\n`);
} finally {
  await client.close().catch(() => undefined);
  rmSync(root, { recursive: true, force: true });
}

process.stdout.write(failures === 0 ? 'MCP smoke test passed.\n' : `MCP smoke test: ${failures} failure(s).\n`);
process.exitCode = failures === 0 ? 0 : 1;
