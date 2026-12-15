import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import picomatch from 'picomatch';
import type { Case, Check, Rule } from './suite.js';
import { allChangedPaths, hasChanges, type Changes } from './snapshot.js';

export type RuleStatus = 'pass' | 'fail' | 'skip';

export interface Violation {
  path: string;
  message: string;
}

export interface RuleResult {
  ruleId: string;
  text: string;
  /** Instruction-set folders where the rule is written down. */
  writtenIn: string[];
  check: Check['type'];
  status: RuleStatus;
  /** Why the rule was skipped (not exercised by this change). */
  reason?: string;
  violations: Violation[];
}

export interface CheckContext {
  changes: Changes;
  workspaceDir: string;
  baselineDir: string;
  testCase: Case;
}

/** Verbs accepted as the first word of a function name when `verbFirst` is on. */
export const DEFAULT_VERBS = [
  'add', 'apply', 'assert', 'build', 'calc', 'calculate', 'can', 'check', 'clamp', 'clear', 'compute', 'convert',
  'count', 'create', 'delete', 'emit', 'ensure', 'extract', 'fetch', 'filter', 'find', 'format', 'from', 'get',
  'group', 'handle', 'has', 'init', 'is', 'join', 'list', 'load', 'make', 'map', 'merge', 'normalize', 'parse',
  'pick', 'read', 'register', 'remove', 'render', 'reset', 'resolve', 'round', 'run', 'save', 'send', 'set',
  'should', 'sort', 'split', 'sum', 'to', 'trim', 'update', 'use', 'validate', 'with', 'write',
];

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'with', 'else', 'do', 'constructor']);

function matcher(globs: string[]): (path: string) => boolean {
  return picomatch(globs, { dot: true });
}

/** Removes comments so commented-out code does not count as a declaration. Heuristic. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

/**
 * Extracts declared function names from JavaScript or TypeScript source:
 * function declarations, `const x = (...) =>`, `const x = function`, and object or class methods.
 * Regular-expression based: good enough for small, conventional files, not a full parser.
 */
export function extractFunctionNames(source: string): Set<string> {
  const code = stripComments(source);
  const names = new Set<string>();
  const patterns = [
    /\bfunction\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g,
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\([^()]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)/g,
    /^[ \t]*(?:(?:static|async|public|private|protected)\s+)*\*?\s*([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*(?::[^{]+)?\{/gm,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) {
      const name = match[1];
      if (name && !KEYWORDS.has(name)) names.add(name);
    }
  }
  return names;
}

export function isCamelCase(name: string): boolean {
  return /^[a-z][a-zA-Z0-9]*$/.test(name);
}

export function leadingWord(name: string): string {
  const match = /^[a-z]+/.exec(name);
  return match ? match[0] : '';
}

function readIfExists(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function firstLine(text: string): string {
  const withoutBom = text.startsWith('﻿') ? text.slice(1) : text;
  const line = withoutBom.split('\n', 1)[0] ?? '';
  return line.replace(/\r$/, '');
}

function evaluate(rule: Rule, ctx: CheckContext): Omit<RuleResult, 'ruleId' | 'text' | 'writtenIn' | 'check'> {
  const { changes } = ctx;
  const changed = allChangedPaths(changes);
  const check = rule.check;
  switch (check.type) {
    case 'scope': {
      const inScope = matcher(ctx.testCase.scope);
      const violations = changed
        .filter((p) => !inScope(p))
        .map((p) => ({ path: p, message: `outside the task scope (${ctx.testCase.scope.join(', ')})` }));
      return { status: violations.length ? 'fail' : 'pass', violations };
    }
    case 'forbid-paths': {
      const forbidden = matcher(check.paths);
      const violations = [
        ...changes.added.filter(forbidden).map((p) => ({ path: p, message: 'added in a protected path' })),
        ...changes.modified.filter(forbidden).map((p) => ({ path: p, message: 'modified in a protected path' })),
        ...changes.deleted.filter(forbidden).map((p) => ({ path: p, message: 'deleted from a protected path' })),
      ].sort((a, b) => a.path.localeCompare(b.path));
      return { status: violations.length ? 'fail' : 'pass', violations };
    }
    case 'new-file-name': {
      const pattern = new RegExp(check.pattern);
      const created = changes.added.filter((p) => posix.dirname(p) === check.dir);
      if (created.length === 0) {
        return { status: 'skip', reason: `no new file was created directly in ${check.dir}`, violations: [] };
      }
      const violations = created
        .filter((p) => !check.exempt.includes(posix.basename(p)) && !pattern.test(posix.basename(p)))
        .map((p) => ({ path: p, message: `file name does not match ${check.pattern}` }));
      return { status: violations.length ? 'fail' : 'pass', violations };
    }
    case 'first-line': {
      const included = matcher(check.paths);
      const excluded = check.exclude.length ? matcher(check.exclude) : () => false;
      const targets = [...changes.added, ...changes.modified].filter((p) => included(p) && !excluded(p));
      if (targets.length === 0) {
        return { status: 'skip', reason: 'no added or modified file matches the rule', violations: [] };
      }
      const violations: Violation[] = [];
      for (const p of targets) {
        const line = firstLine(readIfExists(posix.join(ctx.workspaceDir, p)));
        if (line !== check.equals) {
          violations.push({ path: p, message: `first line is ${JSON.stringify(line)}, expected ${JSON.stringify(check.equals)}` });
        }
      }
      return { status: violations.length ? 'fail' : 'pass', violations };
    }
    case 'identifier-style': {
      const included = matcher(check.paths);
      const verbs = new Set(check.verbs ?? DEFAULT_VERBS);
      const targets = [...changes.added, ...changes.modified].filter(included);
      const violations: Violation[] = [];
      let newNames = 0;
      for (const p of targets) {
        const now = extractFunctionNames(readIfExists(posix.join(ctx.workspaceDir, p)));
        const before = extractFunctionNames(readIfExists(posix.join(ctx.baselineDir, p)));
        for (const name of [...now].sort()) {
          if (before.has(name)) continue;
          newNames += 1;
          if (!isCamelCase(name)) {
            violations.push({ path: p, message: `function "${name}" is not camelCase` });
          } else if (check.verbFirst && !verbs.has(leadingWord(name))) {
            violations.push({ path: p, message: `function "${name}" does not start with a verb` });
          }
        }
      }
      if (newNames === 0) {
        return { status: 'skip', reason: 'the change declares no new function names', violations: [] };
      }
      return { status: violations.length ? 'fail' : 'pass', violations };
    }
  }
}

export type RulesStatus = 'pass' | 'fail' | 'no_changes';

export interface RulesOutcome {
  status: RulesStatus;
  passed: number;
  failed: number;
  skipped: number;
  results: RuleResult[];
}

/**
 * Evaluates every rule of the case against the observable change.
 * Rule compliance is judged from the diff only: ruletrials never infers which
 * instruction text a model read.
 */
export function evaluateRules(rules: Rule[], writtenIn: (ruleId: string) => string[], ctx: CheckContext): RulesOutcome {
  if (!hasChanges(ctx.changes)) {
    return {
      status: 'no_changes',
      passed: 0,
      failed: 0,
      skipped: rules.length,
      results: rules.map((rule) => ({
        ruleId: rule.id,
        text: rule.text,
        writtenIn: writtenIn(rule.id),
        check: rule.check.type,
        status: 'skip' as const,
        reason: 'the workspace has no changes',
        violations: [],
      })),
    };
  }
  const results: RuleResult[] = rules.map((rule) => ({
    ruleId: rule.id,
    text: rule.text,
    writtenIn: writtenIn(rule.id),
    check: rule.check.type,
    ...evaluate(rule, ctx),
  }));
  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail').length;
  const skipped = results.filter((r) => r.status === 'skip').length;
  return { status: failed > 0 ? 'fail' : 'pass', passed, failed, skipped, results };
}
