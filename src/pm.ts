import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun';

const LOCKFILES: [string, PackageManager][] = [
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['package-lock.json', 'npm'],
];

/** Detect the package manager from lockfiles, `packageManager` field, or user agent. */
export function detectPM(cwd: string = process.cwd()): PackageManager {
  for (const [file, pm] of LOCKFILES) {
    if (existsSync(join(cwd, file))) return pm;
  }
  const pkgPath = join(cwd, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { packageManager?: string };
      const name = pkg.packageManager?.split('@')[0];
      if (name === 'npm' || name === 'pnpm' || name === 'yarn' || name === 'bun') return name;
    } catch {
      // Ignore invalid package.json during PM detection.
    }
  }
  const ua = process.env.npm_config_user_agent ?? '';
  if (ua.startsWith('bun/')) return 'bun';
  if (ua.startsWith('pnpm/')) return 'pnpm';
  if (ua.startsWith('yarn/')) return 'yarn';
  return 'npm';
}

export interface CommandSpec {
  cmd: string;
  args: string[];
}

/** Build an install command spec for the given package manager. */
export function installCommand(pm: PackageManager, packages: string[] = [], dev = false): CommandSpec {
  if (packages.length === 0) return { cmd: pm, args: ['install'] };
  switch (pm) {
    case 'pnpm':
      return { cmd: 'pnpm', args: ['add', ...(dev ? ['-D'] : []), ...packages] };
    case 'yarn':
      return { cmd: 'yarn', args: ['add', ...(dev ? ['-D'] : []), ...packages] };
    case 'bun':
      return { cmd: 'bun', args: ['add', ...(dev ? ['-d'] : []), ...packages] };
    default:
      return { cmd: 'npm', args: ['install', ...(dev ? ['-D'] : []), ...packages] };
  }
}

/** Build a command spec to run a package binary (`npx` / `pnpm exec` / `yarn` / `bunx`). */
export function runBinCommand(pm: PackageManager, bin: string, args: string[] = []): CommandSpec {
  switch (pm) {
    case 'pnpm':
      return { cmd: 'pnpm', args: ['exec', bin, ...args] };
    case 'yarn':
      return { cmd: 'yarn', args: [bin, ...args] };
    case 'bun':
      return { cmd: 'bunx', args: [bin, ...args] };
    default:
      return { cmd: 'npx', args: [bin, ...args] };
  }
}

/** Build a command spec to upgrade packages to `@latest`. */
export function upgradeCommand(pm: PackageManager, packages: string[]): CommandSpec {
  const targets = packages.map((name) => (name.includes('@', 1) ? name : `${name}@latest`));
  switch (pm) {
    case 'pnpm':
      return { cmd: 'pnpm', args: ['up', ...targets] };
    case 'yarn':
      return { cmd: 'yarn', args: ['up', ...targets] };
    case 'bun':
      return { cmd: 'bun', args: ['update', ...targets] };
    default:
      return { cmd: 'npm', args: ['install', ...targets] };
  }
}

/** Format a command spec as a shell-friendly display string. */
export function formatCommand(spec: CommandSpec): string {
  return [spec.cmd, ...spec.args].join(' ');
}
