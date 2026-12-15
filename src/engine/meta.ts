import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import os from 'node:os';

/** Root folder of the installed package (contains package.json, suites/ and examples/). */
export const PACKAGE_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

export const BUNDLED_SUITES_DIR = join(PACKAGE_ROOT, 'suites');
export const EXAMPLES_DIR = join(PACKAGE_ROOT, 'examples');

function readVersion(): string {
  const raw = readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8');
  const parsed = JSON.parse(raw) as { version?: unknown };
  return typeof parsed.version === 'string' ? parsed.version : '0.0.0';
}

export const VERSION = readVersion();

export const TOOL = { name: 'ruletrials', version: VERSION } as const;

export function platformInfo(): { os: string; node: string } {
  return { os: `${os.platform()} ${os.release()} (${os.arch()})`, node: process.version };
}
