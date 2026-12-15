/** Exit codes shared by the CLI. Documented in README and docs/CLI.md. */
export const EXIT = {
  /** Command succeeded (for `score`: every trial passed both scores). */
  OK: 0,
  /** A trial was evaluated and did not pass, or the demo did not match its expectations. */
  TRIAL_FAILED: 1,
  /** Bad command line: unknown command or option, missing or invalid argument. */
  USAGE: 2,
  /** Input problem: missing run, invalid suite, case or import file. */
  INPUT: 3,
  /** Unexpected internal error. */
  INTERNAL: 4,
} as const;

export type ErrorKind = 'usage' | 'input';

export class RuleTrialsError extends Error {
  readonly kind: ErrorKind;
  readonly hint: string | undefined;

  constructor(kind: ErrorKind, message: string, hint?: string) {
    super(message);
    this.name = 'RuleTrialsError';
    this.kind = kind;
    this.hint = hint;
  }
}

export function usageError(message: string, hint?: string): RuleTrialsError {
  return new RuleTrialsError('usage', message, hint);
}

export function inputError(message: string, hint?: string): RuleTrialsError {
  return new RuleTrialsError('input', message, hint);
}

export function exitCodeFor(error: unknown): number {
  if (error instanceof RuleTrialsError) {
    return error.kind === 'usage' ? EXIT.USAGE : EXIT.INPUT;
  }
  return EXIT.INTERNAL;
}
