// Functional checks for the add-farewell case. Runs outside the editable copy.
// Protocol: print {"schema":"ruletrials/verify@1","checks":[...]} and exit 0 only if all passed.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const workspace = process.env.RULETRIALS_WORKSPACE;
const checks = [];

async function check(name, fn) {
  try {
    const result = await fn();
    checks.push(result === true ? { name, ok: true } : { name, ok: false, detail: String(result) });
  } catch (error) {
    checks.push({ name, ok: false, detail: `threw: ${error instanceof Error ? error.message : String(error)}` });
  }
}

const load = () => import(pathToFileURL(join(workspace, 'src/greet.js')).href);
const expect = (actual, expected) => actual === expected || `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;

await check('sayGoodbye("Ada") === "Goodbye, Ada!"', async () => expect((await load()).sayGoodbye('Ada'), 'Goodbye, Ada!'));
await check('sayHello still works', async () => expect((await load()).sayHello('ada'), 'Hello, Ada!'));

const ok = checks.every((c) => c.ok);
process.stdout.write(`${JSON.stringify({ schema: 'ruletrials/verify@1', checks })}\n`);
process.exit(ok ? 0 : 1);
