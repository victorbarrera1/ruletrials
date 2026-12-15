import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createTwoFilesPatch } from 'diff';
import type { Changes } from './snapshot.js';

const MAX_TEXT_BYTES = 512 * 1024;

function readText(path: string): string | null {
  if (!existsSync(path)) return '';
  const stat = lstatSync(path);
  if (stat.isSymbolicLink()) return `symlink -> ${readlinkSync(path)}\n`;
  if (stat.size > MAX_TEXT_BYTES) return null;
  const data = readFileSync(path);
  if (data.includes(0)) return null;
  return data.toString('utf8');
}

/** Builds a unified diff between the baseline copy and the workspace for the changed files. */
export function buildUnifiedDiff(baselineDir: string, workspaceDir: string, changes: Changes): string {
  const parts: string[] = [];
  const entries: Array<[string, 'added' | 'modified' | 'deleted']> = [
    ...changes.added.map((p) => [p, 'added'] as [string, 'added']),
    ...changes.modified.map((p) => [p, 'modified'] as [string, 'modified']),
    ...changes.deleted.map((p) => [p, 'deleted'] as [string, 'deleted']),
  ];
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  for (const [path, kind] of entries) {
    const before = kind === 'added' ? '' : readText(join(baselineDir, path));
    const after = kind === 'deleted' ? '' : readText(join(workspaceDir, path));
    if (before === null || after === null) {
      parts.push(`Binary or large file ${kind}: ${path}\n`);
      continue;
    }
    parts.push(
      createTwoFilesPatch(
        kind === 'added' ? '/dev/null' : `a/${path}`,
        kind === 'deleted' ? '/dev/null' : `b/${path}`,
        before,
        after,
        undefined,
        undefined,
        { context: 3 },
      ),
    );
  }
  return parts.join('');
}
