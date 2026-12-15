// Shared helpers for the acme-monorepo verifiers.
// Verifiers live outside the editable workspace. ruletrials runs each one in a
// fresh Node.js process with RULETRIALS_WORKSPACE pointing at the copy to check.
// Protocol: print one JSON line {"schema":"ruletrials/verify@1","checks":[...]}
// on stdout and exit 0 when every check passed, 1 otherwise.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const workspace = process.env.RULETRIALS_WORKSPACE;
if (!workspace) {
  console.error('RULETRIALS_WORKSPACE is not set');
  process.exit(2);
}

const checks = [];

export function importFromWorkspace(relativePath) {
  return import(pathToFileURL(join(workspace, relativePath)).href);
}

export function equals(actual, expected) {
  if (Object.is(actual, expected)) return true;
  return `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;
}

export async function check(name, fn) {
  try {
    const outcome = await fn();
    if (outcome === true) {
      checks.push({ name, ok: true });
    } else {
      checks.push({ name, ok: false, detail: String(outcome) });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    checks.push({ name, ok: false, detail: `threw: ${message}` });
  }
}

export function finish() {
  process.stdout.write(`${JSON.stringify({ schema: 'ruletrials/verify@1', checks })}\n`);
  process.exit(checks.length > 0 && checks.every((c) => c.ok) ? 0 : 1);
}
