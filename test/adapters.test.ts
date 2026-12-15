import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLIENTS, PREPARE_CLIENTS, renderInstructions } from '../src/engine/adapters.js';
import { loadSuite } from '../src/engine/suite.js';

const suite = loadSuite().suite;
const paths = (client: (typeof PREPARE_CLIENTS)[number]) => renderInstructions(client, suite).files.map((f) => f.path).sort();

describe('client adapters', () => {
  it('Claude Code gets CLAUDE.md at the root and in the adapters folder', () => {
    assert.deepEqual(paths('claude-code'), ['CLAUDE.md', 'packages/inventory/src/adapters/CLAUDE.md']);
  });

  it('Codex gets AGENTS.md at the root and in the adapters folder', () => {
    assert.deepEqual(paths('codex'), ['AGENTS.md', 'packages/inventory/src/adapters/AGENTS.md']);
  });

  it('Cursor gets .mdc rules: always-on at the root, glob-scoped for the folder', () => {
    const { files } = renderInstructions('cursor', suite);
    assert.deepEqual(files.map((f) => f.path).sort(), ['.cursor/rules/packages-inventory-src-adapters.mdc', '.cursor/rules/repository.mdc']);
    const root = files.find((f) => f.path.endsWith('repository.mdc'));
    const nested = files.find((f) => f.path.endsWith('adapters.mdc'));
    assert.match(root?.content ?? '', /^---\n[\s\S]*alwaysApply: true[\s\S]*\n---\n/);
    assert.match(nested?.content ?? '', /globs: packages\/inventory\/src\/adapters\/\*\*/);
    assert.match(nested?.content ?? '', /alwaysApply: false/);
  });

  it('Antigravity gets .agents/rules with always_on and glob triggers', () => {
    const { files } = renderInstructions('antigravity', suite);
    assert.deepEqual(files.map((f) => f.path).sort(), ['.agents/rules/packages-inventory-src-adapters.md', '.agents/rules/repository.md']);
    assert.match(files.find((f) => f.path.endsWith('repository.md'))?.content ?? '', /trigger: always_on/);
    assert.match(files.find((f) => f.path.endsWith('adapters.md'))?.content ?? '', /trigger: glob/);
  });

  it('control writes no rules', () => {
    assert.deepEqual(paths('control'), []);
  });

  it('every client carries the same rule texts', () => {
    const allTexts = suite.rules.map((r) => r.text);
    for (const client of CLIENTS) {
      const body = renderInstructions(client, suite).files.map((f) => f.content).join('\n');
      for (const text of allTexts) assert.ok(body.includes(text), `${client} is missing: ${text.slice(0, 40)}`);
    }
  });

  it('records the adaptation with documentation sources and no file contents', () => {
    for (const client of CLIENTS) {
      const { adaptation } = renderInstructions(client, suite);
      assert.equal(adaptation.client, client);
      assert.ok(adaptation.sources.length > 0);
      for (const f of adaptation.files) assert.equal('content' in f, false);
    }
  });
});
