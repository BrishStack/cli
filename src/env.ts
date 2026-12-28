import pc from 'picocolors';

export interface CliFlags {
  yes: boolean;
  json: boolean;
  help: boolean;
}

/** True when stdout & stdin are interactive TTYs and CI is not set. */
export function isInteractive(flags?: Partial<CliFlags>): boolean {
  if (flags?.json) return false;
  if (process.env.CI && process.env.CI !== '0' && process.env.CI !== 'false') return false;
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/** Extract common `--yes`/`-y`, `--json`, and `--help`/`-h` flags without consuming command args. */
export function readCommonFlags(argv: string[]): CliFlags {
  return {
    yes: argv.includes('--yes') || argv.includes('-y'),
    json: argv.includes('--json'),
    help: argv.includes('--help') || argv.includes('-h'),
  };
}

/** Render the branded BrishStack CLI header line. */
export function header(subtitle?: string): string {
  const brand = `${pc.bold(pc.cyan('Brish'))}${pc.bold('Stack')}`;
  return subtitle ? `${brand} ${pc.dim('·')} ${pc.dim(subtitle)}` : brand;
}

/** Write JSON output consistently with trailing newline. */
export function printJson(value: unknown, write: (text: string) => void = (t) => console.log(t)): void {
  write(JSON.stringify(value, null, 2));
}
