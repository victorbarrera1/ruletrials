import type { InstructionSet, Rule, Suite } from './suite.js';
import { usageError } from './errors.js';

/** The four coding agents ruletrials writes instruction files for. */
export const CLIENTS = ['antigravity', 'claude-code', 'codex', 'cursor'] as const;
export type Client = (typeof CLIENTS)[number];

/**
 * Clients accepted by `prepare`:
 * - the four real clients;
 * - `control`: same repository with no instruction files, as an A/B baseline;
 * - `synthetic`: hand-written changes used by the demo and the tests. Never an agent.
 */
export const PREPARE_CLIENTS = [...CLIENTS, 'control', 'synthetic'] as const;
export type PrepareClient = (typeof PREPARE_CLIENTS)[number];

export function isPrepareClient(value: string): value is PrepareClient {
  return (PREPARE_CLIENTS as readonly string[]).includes(value);
}

export function assertPrepareClient(value: string): PrepareClient {
  if (!isPrepareClient(value)) {
    throw usageError(`Unknown client "${value}".`, `Use one of: ${PREPARE_CLIENTS.join(', ')}.`);
  }
  return value;
}

export interface RenderedFile {
  /** POSIX path relative to the workspace root. */
  path: string;
  content: string;
  /** Instruction-set folder this file carries. */
  sourceDir: string;
  ruleIds: string[];
  /** How the client loads this file, according to its documentation. */
  activation: string;
}

export interface Adaptation {
  client: PrepareClient;
  files: Omit<RenderedFile, 'content'>[];
  notes: string[];
  /** Documentation pages the layout follows. */
  sources: string[];
}

const DOCS: Record<PrepareClient, string[]> = {
  'claude-code': ['https://code.claude.com/docs/en/memory'],
  codex: ['https://developers.openai.com/codex/guides/agents-md'],
  cursor: ['https://cursor.com/docs/context/rules'],
  antigravity: ['https://antigravity.google/docs/rules'],
  control: [],
  synthetic: [],
};

function ruleTexts(set: InstructionSet, rules: Rule[]): string[] {
  return set.rules.map((id) => {
    const rule = rules.find((r) => r.id === id);
    if (!rule) throw new Error(`unknown rule ${id}`);
    return rule.text;
  });
}

function markdownBody(set: InstructionSet, rules: Rule[]): string {
  const bullets = ruleTexts(set, rules)
    .map((text) => `- ${text}`)
    .join('\n');
  return `# ${set.title}\n\n${bullets}\n`;
}

function slugForDir(dir: string): string {
  return dir === '.' ? 'repository' : dir.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

function joinRel(dir: string, file: string): string {
  return dir === '.' ? file : `${dir}/${file}`;
}

function yamlString(value: string): string {
  return JSON.stringify(value);
}

function renderMarkdownPerDir(suite: Suite, fileName: string, rootActivation: string, nestedActivation: string): RenderedFile[] {
  return suite.instructionSets.map((set) => ({
    path: joinRel(set.dir, fileName),
    content: markdownBody(set, suite.rules),
    sourceDir: set.dir,
    ruleIds: [...set.rules],
    activation: set.dir === '.' ? rootActivation : nestedActivation,
  }));
}

function renderCursor(suite: Suite): RenderedFile[] {
  return suite.instructionSets.map((set) => {
    const isRoot = set.dir === '.';
    const frontmatter = isRoot
      ? `---\ndescription: ${yamlString(set.title)}\nalwaysApply: true\n---\n`
      : `---\ndescription: ${yamlString(set.title)}\nglobs: ${set.dir}/**\nalwaysApply: false\n---\n`;
    return {
      path: `.cursor/rules/${slugForDir(set.dir)}.mdc`,
      content: `${frontmatter}\n${markdownBody(set, suite.rules)}`,
      sourceDir: set.dir,
      ruleIds: [...set.rules],
      activation: isRoot ? 'alwaysApply: true (every request)' : `globs: ${set.dir}/** (attached when matching files are in context)`,
    };
  });
}

function renderAntigravity(suite: Suite): RenderedFile[] {
  return suite.instructionSets.map((set) => {
    const isRoot = set.dir === '.';
    const frontmatter = isRoot
      ? `---\ntrigger: always_on\ndescription: ${yamlString(set.title)}\n---\n`
      : `---\ntrigger: glob\ndescription: ${yamlString(set.title)}\nglobs: ${set.dir}/**\n---\n`;
    return {
      path: `.agents/rules/${slugForDir(set.dir)}.md`,
      content: `${frontmatter}\n${markdownBody(set, suite.rules)}`,
      sourceDir: set.dir,
      ruleIds: [...set.rules],
      activation: isRoot ? 'trigger: always_on (every turn)' : `trigger: glob on ${set.dir}/** (when the agent works with matching files)`,
    };
  });
}

/** Renders the suite's common rule specification into the layout a client documents. */
export function renderInstructions(client: PrepareClient, suite: Suite): { files: RenderedFile[]; adaptation: Adaptation } {
  let files: RenderedFile[];
  const notes: string[] = [];
  switch (client) {
    case 'claude-code':
      files = renderMarkdownPerDir(
        suite,
        'CLAUDE.md',
        'CLAUDE.md in the working directory: loaded at session start',
        'nested CLAUDE.md: loaded on demand, once Claude reads, writes or edits a file in that subdirectory',
      );
      notes.push('Nested rules use subdirectory CLAUDE.md files, which Claude Code loads on demand rather than at launch.');
      break;
    case 'codex':
      files = renderMarkdownPerDir(
        suite,
        'AGENTS.md',
        'AGENTS.md at the project root: concatenated at startup',
        'nested AGENTS.md: part of the startup chain only when Codex starts in that folder or below it',
      );
      notes.push(
        'Codex walks AGENTS.md files from the project root down to the current directory. Started from the repository root, nested files are only seen if the agent opens them.',
      );
      break;
    case 'cursor':
      files = renderCursor(suite);
      notes.push('Cursor project rules live only in .cursor/rules/*.mdc, so folder rules become glob-scoped rules instead of nested files.');
      break;
    case 'antigravity':
      files = renderAntigravity(suite);
      notes.push(
        'Antigravity reads AGENTS.md only from the workspace folder and its parents, so folder rules become .agents/rules files with trigger: glob.',
      );
      break;
    case 'synthetic':
      files = renderMarkdownPerDir(suite, 'AGENTS.md', 'AGENTS.md (reference layout)', 'nested AGENTS.md (reference layout)');
      notes.push('Synthetic trials are hand-written changes. No agent reads these files; they are written so the copy matches a real trial.');
      break;
    case 'control':
      files = [];
      notes.push('Control trials get no instruction files. Use them as the baseline for an A/B comparison.');
      break;
  }
  return {
    files,
    adaptation: {
      client,
      files: files.map(({ content: _content, ...rest }) => rest),
      notes,
      sources: DOCS[client],
    },
  };
}
