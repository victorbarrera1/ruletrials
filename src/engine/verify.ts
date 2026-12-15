import { execFile } from 'node:child_process';
import { z } from 'zod';

export type FunctionalStatus = 'pass' | 'fail' | 'error';

export interface FunctionalCheck {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface FunctionalOutcome {
  status: FunctionalStatus;
  passed: number;
  total: number;
  checks: FunctionalCheck[];
  durationMs: number;
  exitCode: number | null;
  /** Set when the verifier crashed, timed out or printed no result. */
  error?: string;
  /** Last part of the verifier's stderr, for debugging. */
  stderr?: string;
}

const VerifyOutput = z.object({
  schema: z.literal('ruletrials/verify@1'),
  checks: z.array(z.object({ name: z.string(), ok: z.boolean(), detail: z.string().optional() })),
});

function lastJsonLine(stdout: string): unknown {
  const lines = stdout.trim().split('\n').reverse();
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('{')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * Runs a suite verifier in a fresh Node.js process against a workspace.
 * The verifier file lives outside the workspace; the code it imports is the
 * workspace code under test, so run trials only on code you are willing to execute.
 */
export function runVerifier(verifierPath: string, workspaceDir: string, timeoutMs: number): Promise<FunctionalOutcome> {
  const started = Date.now();
  return new Promise((resolvePromise) => {
    execFile(
      process.execPath,
      [verifierPath],
      {
        cwd: workspaceDir,
        timeout: timeoutMs,
        killSignal: 'SIGKILL',
        maxBuffer: 2 * 1024 * 1024,
        env: {
          PATH: process.env.PATH ?? '',
          HOME: process.env.HOME ?? '',
          RULETRIALS_WORKSPACE: workspaceDir,
          NODE_ENV: 'test',
        },
      },
      (error, stdout, stderr) => {
        const durationMs = Date.now() - started;
        const exitCode = error && typeof error.code === 'number' ? error.code : error ? null : 0;
        const stderrTail = stderr.trim().slice(-2000) || undefined;
        if (error && (error.killed || error.signal)) {
          resolvePromise({
            status: 'error',
            passed: 0,
            total: 0,
            checks: [],
            durationMs,
            exitCode,
            error: `verifier stopped after ${timeoutMs} ms (${error.signal ?? 'killed'})`,
            ...(stderrTail ? { stderr: stderrTail } : {}),
          });
          return;
        }
        const parsed = VerifyOutput.safeParse(lastJsonLine(stdout));
        if (!parsed.success) {
          resolvePromise({
            status: 'error',
            passed: 0,
            total: 0,
            checks: [],
            durationMs,
            exitCode,
            error: 'verifier printed no ruletrials/verify@1 result',
            ...(stderrTail ? { stderr: stderrTail } : {}),
          });
          return;
        }
        const checks: FunctionalCheck[] = parsed.data.checks.map((c) =>
          c.detail === undefined ? { name: c.name, ok: c.ok } : { name: c.name, ok: c.ok, detail: c.detail },
        );
        const passed = checks.filter((c) => c.ok).length;
        const ok = exitCode === 0 && checks.length > 0 && passed === checks.length;
        resolvePromise({
          status: ok ? 'pass' : 'fail',
          passed,
          total: checks.length,
          checks,
          durationMs,
          exitCode,
          ...(stderrTail ? { stderr: stderrTail } : {}),
        });
      },
    );
  });
}
