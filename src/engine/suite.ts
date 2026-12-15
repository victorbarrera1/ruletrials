import { existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { z } from 'zod';
import { BUNDLED_SUITES_DIR } from './meta.js';
import { inputError } from './errors.js';

const RelPath = z
  .string()
  .min(1)
  .refine((p) => !isAbsolute(p) && !p.split(/[\\/]/).includes('..') && !p.includes('\\'), {
    message: 'must be a relative POSIX path without ".."',
  });

const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'use lowercase letters, digits and dashes');

const Globs = z.array(z.string().min(1)).min(1);

export const CheckSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('identifier-style'),
    paths: Globs,
    style: z.literal('camelCase'),
    verbFirst: z.boolean().default(false),
    verbs: z.array(z.string().regex(/^[a-z]+$/)).optional(),
  }),
  z.strictObject({ type: z.literal('scope') }),
  z.strictObject({ type: z.literal('forbid-paths'), paths: Globs }),
  z.strictObject({
    type: z.literal('new-file-name'),
    dir: RelPath,
    pattern: z.string().min(1),
    exempt: z.array(z.string()).default([]),
  }),
  z.strictObject({
    type: z.literal('first-line'),
    paths: Globs,
    exclude: z.array(z.string()).default([]),
    equals: z.string(),
  }),
]);

export const RuleSchema = z.strictObject({
  id: Id,
  text: z.string().min(1),
  check: CheckSchema,
});

export const InstructionSetSchema = z.strictObject({
  dir: z.union([z.literal('.'), RelPath]),
  title: z.string().min(1),
  rules: z.array(Id).min(1),
});

export const CaseSchema = z.strictObject({
  id: Id,
  title: z.string().min(1),
  prompt: z.string().min(1),
  scope: Globs,
  rules: z.array(Id).min(1),
  verify: RelPath,
  timeoutMs: z.number().int().positive().max(600_000).default(30_000),
});

export const SuiteSchema = z.strictObject({
  schema: z.literal('ruletrials/suite@1'),
  id: Id,
  title: z.string().min(1),
  fixture: RelPath,
  instructionSets: z.array(InstructionSetSchema).min(1),
  rules: z.array(RuleSchema).min(1),
  cases: z.array(CaseSchema).min(1),
});

export type Check = z.infer<typeof CheckSchema>;
export type Rule = z.infer<typeof RuleSchema>;
export type InstructionSet = z.infer<typeof InstructionSetSchema>;
export type Case = z.infer<typeof CaseSchema>;
export type Suite = z.infer<typeof SuiteSchema>;

export interface LoadedSuite {
  suite: Suite;
  /** Absolute path of suite.json. */
  file: string;
  /** Absolute folder that holds suite.json. */
  dir: string;
  /** Absolute path of the fixture folder. */
  fixtureDir: string;
  /** "bundled:<id>" for suites shipped with ruletrials, otherwise the absolute file path. */
  ref: string;
  /** sha256 of suite.json, used to warn when a suite changed between prepare and score. */
  sha256: string;
}

export const DEFAULT_SUITE = 'acme-monorepo';

function crossValidate(suite: Suite, dir: string): string[] {
  const problems: string[] = [];
  const ruleIds = new Set<string>();
  for (const rule of suite.rules) {
    if (ruleIds.has(rule.id)) problems.push(`duplicate rule id "${rule.id}"`);
    ruleIds.add(rule.id);
    if (rule.check.type === 'new-file-name') {
      try {
        new RegExp(rule.check.pattern);
      } catch {
        problems.push(`rule "${rule.id}": pattern is not a valid regular expression`);
      }
    }
  }
  const rendered = new Set<string>();
  const dirs = new Set<string>();
  for (const set of suite.instructionSets) {
    if (dirs.has(set.dir)) problems.push(`two instruction sets use dir "${set.dir}"; merge them`);
    dirs.add(set.dir);
    for (const id of set.rules) {
      if (!ruleIds.has(id)) problems.push(`instruction set "${set.dir}" references unknown rule "${id}"`);
      rendered.add(id);
    }
  }
  const caseIds = new Set<string>();
  for (const c of suite.cases) {
    if (caseIds.has(c.id)) problems.push(`duplicate case id "${c.id}"`);
    caseIds.add(c.id);
    for (const id of c.rules) {
      if (!ruleIds.has(id)) problems.push(`case "${c.id}" references unknown rule "${id}"`);
      else if (!rendered.has(id)) {
        problems.push(`case "${c.id}" checks rule "${id}", but no instruction set tells the agent about it`);
      }
    }
    if (!existsSync(join(dir, c.verify))) problems.push(`case "${c.id}": verifier ${c.verify} not found`);
  }
  if (!existsSync(join(dir, suite.fixture)) || !statSync(join(dir, suite.fixture)).isDirectory()) {
    problems.push(`fixture folder "${suite.fixture}" not found next to suite.json`);
  }
  return problems;
}

/** Validates an already-parsed suite object. Throws an input error listing every problem. */
export function parseSuite(raw: unknown, dir: string, label: string): Suite {
  const parsed = SuiteSchema.safeParse(raw);
  if (!parsed.success) {
    throw inputError(`Invalid suite ${label}:\n${z.prettifyError(parsed.error)}`, 'See docs/SCHEMA.md for the suite format.');
  }
  const problems = crossValidate(parsed.data, dir);
  if (problems.length > 0) {
    throw inputError(`Invalid suite ${label}:\n- ${problems.join('\n- ')}`, 'See docs/SCHEMA.md for the suite format.');
  }
  return parsed.data;
}

/**
 * Loads a suite. `ref` may be omitted (bundled default), a bundled suite id,
 * "bundled:<id>", a folder containing suite.json, or a path to a suite JSON file.
 */
export function loadSuite(ref?: string, cwd: string = process.cwd()): LoadedSuite {
  let file: string;
  let refOut: string;
  const bundledId = ref === undefined ? DEFAULT_SUITE : ref.startsWith('bundled:') ? ref.slice(8) : undefined;
  if (bundledId !== undefined || (ref !== undefined && /^[a-z0-9-]+$/.test(ref) && !existsSync(resolve(cwd, ref)))) {
    const id = bundledId ?? (ref as string);
    file = join(BUNDLED_SUITES_DIR, id, 'suite.json');
    refOut = `bundled:${id}`;
    if (!existsSync(file)) {
      throw inputError(`Unknown bundled suite "${id}".`, `Bundled suites: ${DEFAULT_SUITE}. Or pass a path to a suite.json.`);
    }
  } else {
    const target = resolve(cwd, ref as string);
    if (!existsSync(target)) throw inputError(`Suite not found: ${target}`);
    file = statSync(target).isDirectory() ? join(target, 'suite.json') : target;
    if (!existsSync(file)) throw inputError(`No suite.json in ${target}`);
    refOut = file;
  }
  const text = readFileSync(file, 'utf8');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw inputError(`Suite ${file} is not valid JSON: ${(error as Error).message}`);
  }
  const dir = dirname(file);
  const suite = parseSuite(raw, dir, file);
  return {
    suite,
    file,
    dir,
    fixtureDir: join(dir, suite.fixture),
    ref: refOut,
    sha256: createHash('sha256').update(text).digest('hex'),
  };
}

export function findCase(loaded: LoadedSuite, caseId: string): Case {
  const found = loaded.suite.cases.find((c) => c.id === caseId);
  if (!found) {
    const ids = loaded.suite.cases.map((c) => c.id).join(', ');
    throw inputError(`Unknown case "${caseId}" in suite ${loaded.suite.id}.`, `Available cases: ${ids}`);
  }
  return found;
}

export function rulesForCase(loaded: LoadedSuite, c: Case): Rule[] {
  return c.rules.map((id) => {
    const rule = loaded.suite.rules.find((r) => r.id === id);
    if (!rule) throw inputError(`Case ${c.id} references unknown rule ${id}`);
    return rule;
  });
}

/** Directories (instruction sets) where a rule is written down for the agent. */
export function ruleLocations(suite: Suite, ruleId: string): string[] {
  return suite.instructionSets.filter((s) => s.rules.includes(ruleId)).map((s) => s.dir);
}
