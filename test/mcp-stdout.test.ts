// The MCP server must keep stdout for protocol messages only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { tempRoot } from './helpers.js';

const serverEntry = fileURLToPath(new URL('../src/mcp/server.js', import.meta.url));

describe('mcp stdio', () => {
  it('writes only JSON-RPC to stdout and logs to stderr', async () => {
    const child = spawn(process.execPath, [serverEntry, '--root', tempRoot()], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString()));
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString()));
    const send = (msg: object) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'prepare_trial', arguments: { client: 'cursor', case: 'scoped-change' } } });

    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline && !/"id":3/.test(stdout)) await new Promise((r) => setTimeout(r, 50));
    child.kill();

    const lines = stdout.split('\n').filter((l) => l.trim().length > 0);
    assert.ok(lines.length >= 3, `expected 3 responses, got: ${stdout}`);
    for (const line of lines) assert.equal(JSON.parse(line).jsonrpc, '2.0');
    assert.match(stderr, /\[ruletrials-mcp\] .*ready on stdio/);
    assert.match(stderr, /prepared /);
  });
});
