import type { DemoResult } from './engine/demo.js';
import type { Report } from './engine/report.js';
import type { ScoreRecord } from './engine/score.js';

/** Plain text table with left-aligned columns. */
export function table(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (cells: string[]) =>
    cells
      .map((c, i) => c.padEnd(widths[i] ?? 0))
      .join('  ')
      .trimEnd();
  return [line(headers), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}

export function markdownTable(headers: string[], rows: string[][]): string {
  const esc = (c: string) => c.replace(/\|/g, '\\|');
  return [
    `| ${headers.map(esc).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`),
  ].join('\n');
}

export function csv(headers: string[], rows: string[][]): string {
  const cell = (c: string) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return [headers, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}

const MATRIX_HEADERS = ['source', 'client', 'model', 'version', 'suite', 'case', 'reps', 'functional', 'rules', 'both', 'first', 'last'];

function matrixRows(report: Report): string[][] {
  return report.matrix.map((m) => [
    m.source,
    m.client,
    m.model,
    m.clientVersion,
    m.suite,
    m.case,
    String(m.repetitions),
    `${m.functionalPasses}/${m.repetitions}`,
    `${m.rulePasses}/${m.repetitions}`,
    `${m.bothPasses}/${m.repetitions}`,
    m.firstDate.slice(0, 10),
    m.lastDate.slice(0, 10),
  ]);
}

export function reportHuman(report: Report): string {
  const real = { ...report, matrix: report.matrix.filter((m) => m.source === 'real') };
  const synthetic = { ...report, matrix: report.matrix.filter((m) => m.source === 'synthetic') };
  const parts: string[] = [];
  parts.push('Real runs');
  parts.push(real.matrix.length ? table(MATRIX_HEADERS, matrixRows(real)) : '  (none)');
  parts.push('');
  parts.push('Synthetic runs (hand-written changes, not agent results)');
  parts.push(synthetic.matrix.length ? table(MATRIX_HEADERS, matrixRows(synthetic)) : '  (none)');
  parts.push('');
  parts.push('Coverage of real runs');
  parts.push(table(['client', 'real runs', 'status'], report.coverage.map((c) => [c.client, String(c.realRuns), c.status])));
  return parts.join('\n');
}

export function reportMarkdown(report: Report): string {
  const lines = ['## RuleTrials results', ''];
  for (const source of ['real', 'synthetic'] as const) {
    const rows = matrixRows({ ...report, matrix: report.matrix.filter((m) => m.source === source) });
    lines.push(source === 'real' ? '### Real runs' : '### Synthetic runs (hand-written changes, not agent results)', '');
    lines.push(rows.length ? markdownTable(MATRIX_HEADERS, rows) : '_No runs._', '');
  }
  lines.push('### Coverage of real runs', '');
  lines.push(markdownTable(['client', 'real runs', 'status'], report.coverage.map((c) => [c.client, String(c.realRuns), c.status])));
  return lines.join('\n');
}

export function reportCsv(report: Report): string {
  return csv(MATRIX_HEADERS, matrixRows(report));
}

export function scoreHuman(score: ScoreRecord, runPath: string): string {
  const changed = [
    ...score.changes.added.map((p) => `  + ${p}`),
    ...score.changes.modified.map((p) => `  ~ ${p}`),
    ...score.changes.deleted.map((p) => `  - ${p}`),
  ];
  const lines = [
    `Run ${score.runId}  (${runPath})`,
    `  client ${score.client}, source ${score.source}, case ${score.case}`,
    `  functional  ${score.functional.status.toUpperCase()}  ${score.functional.passed}/${score.functional.total} checks`,
  ];
  if (score.rules.status === 'no_changes') {
    lines.push('  rules       NO_CHANGES  the workspace is unchanged, so no rule was exercised');
  } else {
    lines.push(
      `  rules       ${score.rules.status.toUpperCase()}  ${score.rules.passed} passed, ${score.rules.failed} failed, ${score.rules.skipped} not exercised`,
    );
  }
  for (const r of score.rules.results.filter((x) => x.status === 'fail')) {
    lines.push(`    x ${r.ruleId}: ${r.violations.map((v) => `${v.path}: ${v.message}`).join('; ')}`);
  }
  if (score.functional.error) lines.push(`    x verifier: ${score.functional.error}`);
  for (const c of score.functional.checks.filter((x) => !x.ok)) {
    lines.push(`    x check "${c.name}"${c.detail ? `: ${c.detail}` : ''}`);
  }
  lines.push(`  verdict     ${score.verdict.toUpperCase()}`);
  lines.push(changed.length ? `  changed files\n${changed.join('\n')}` : '  changed files: none');
  for (const w of score.warnings) lines.push(`  warning: ${w}`);
  return lines.join('\n');
}

export function demoHuman(result: DemoResult): string {
  const rows = result.rows.map((r) => [
    r.solution,
    r.changedFiles.length ? r.changedFiles.join(' ') : '(none)',
    `${r.functional.status} ${r.functional.passed}/${r.functional.total}`,
    r.rules.status === 'no_changes' ? 'no_changes' : `${r.rules.status} ${r.rules.passed}/${r.rules.passed + r.rules.failed}${r.rules.failedRules.length ? ` (${r.rules.failedRules.join(', ')})` : ''}`,
    r.verdict,
    r.matchesExpectation ? 'yes' : 'NO',
  ]);
  return [
    `RuleTrials demo: case ${result.case.id} ("${result.case.title}")`,
    'Every change below is SYNTHETIC: written by hand and labelled, no agent was run.',
    '',
    table(['solution', 'changed files', 'functional', 'rules', 'verdict', 'as expected'], rows),
    '',
    result.ok
      ? 'OK: both scores matched the expected outcome for every solution.'
      : 'FAILED: at least one solution did not score as expected.',
    `Runs kept in ${result.runsDir}`,
  ].join('\n');
}
