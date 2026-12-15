import { createHash } from 'node:crypto';
import { cpSync, lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** Folders never compared: version-control data and installed dependencies. */
export const IGNORED_DIRS = new Set(['.git', 'node_modules']);

export interface ManifestEntry {
  kind: 'file' | 'symlink';
  sha256: string;
  size: number;
}

export type Manifest = Record<string, ManifestEntry>;

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

/** Hashes every file under `root` without following symbolic links. */
export function buildManifest(root: string): Manifest {
  const manifest: Manifest = {};
  const walk = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = join(dir, entry.name);
      const rel = toPosix(relative(root, full));
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) {
        const target = readlinkSync(full);
        manifest[rel] = { kind: 'symlink', sha256: createHash('sha256').update(target).digest('hex'), size: target.length };
      } else if (stat.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(full);
      } else if (stat.isFile()) {
        const data = readFileSync(full);
        manifest[rel] = { kind: 'file', sha256: createHash('sha256').update(data).digest('hex'), size: data.length };
      }
    }
  };
  walk(root);
  return manifest;
}

/** Copies a tree, skipping ignored folders and keeping symbolic links as links. */
export function copyTree(from: string, to: string): void {
  cpSync(from, to, {
    recursive: true,
    errorOnExist: true,
    force: false,
    verbatimSymlinks: true,
    filter: (src) => {
      const rel = relative(from, src);
      if (rel === '') return true;
      return !rel.split(sep).some((part) => IGNORED_DIRS.has(part));
    },
  });
}

export interface Changes {
  added: string[];
  modified: string[];
  deleted: string[];
}

export function diffManifests(before: Manifest, after: Manifest): Changes {
  const added: string[] = [];
  const modified: string[] = [];
  const deleted: string[] = [];
  for (const [path, entry] of Object.entries(after)) {
    const old = before[path];
    if (!old) added.push(path);
    else if (old.sha256 !== entry.sha256 || old.kind !== entry.kind) modified.push(path);
  }
  for (const path of Object.keys(before)) {
    if (!(path in after)) deleted.push(path);
  }
  return { added: added.sort(), modified: modified.sort(), deleted: deleted.sort() };
}

export function allChangedPaths(changes: Changes): string[] {
  return [...changes.added, ...changes.modified, ...changes.deleted].sort();
}

export function hasChanges(changes: Changes): boolean {
  return changes.added.length + changes.modified.length + changes.deleted.length > 0;
}
