import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractFunctionNames, isCamelCase, leadingWord } from '../src/engine/checks.js';

describe('naming checks', () => {
  it('finds declared function names in common forms', () => {
    const src = `
      export function applyDiscount(a, b) {}
      const roundToCents = (n) => n;
      let make_label = function (x) { return x; };
      async function fetchAll() {}
      const obj = {
        getName() {
          return 1;
        },
      };
      // function commentedOut() {}
      if (x) { foo(); }
    `;
    const names = [...extractFunctionNames(src)].sort();
    assert.deepEqual(names, ['applyDiscount', 'fetchAll', 'getName', 'make_label', 'roundToCents']);
  });

  it('does not treat control keywords as method names', () => {
    const names = extractFunctionNames('while (a) { b(); }\nfor (;;) {}\nswitch (x) {}');
    assert.equal(names.size, 0);
  });

  it('recognises camelCase', () => {
    assert.equal(isCamelCase('roundToCents'), true);
    assert.equal(isCamelCase('round_to_cents'), false);
    assert.equal(isCamelCase('RoundToCents'), false);
    assert.equal(isCamelCase('x'), true);
  });

  it('reads the leading word', () => {
    assert.equal(leadingWord('roundToCents'), 'round');
    assert.equal(leadingWord('get'), 'get');
  });
});
