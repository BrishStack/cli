import { spawnSync } from 'node:child_process';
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

/**
 * Brings packages to their newest version. In one command where the package manager keeps each in its list: our packages
 * ask for each other's exact version, so one half of them cannot go ahead.
 */
export function upgradeCommands(pm: PackageManager, packages: string[], devPackages: string[]): CommandSpec[] {
  const newest = (names: string[]) => names.map((name) => `${name}@latest`);
  const all = newest([...packages, ...devPackages]);
  if (all.length === 0) return [];
  if (pm === 'npm') return [{ cmd: 'npm', args: ['install', ...all] }];
  if (pm === 'pnpm') return [{ cmd: 'pnpm', args: ['update', ...all] }];
  return [
    ...(packages.length ? [installCommand(pm, newest(packages))] : []),
    ...(devPackages.length ? [installCommand(pm, newest(devPackages), true)] : []),
  ];
}

/** Runs a command of the package manager. On Windows those are `.cmd` files, which only a shell starts. */
export function runCommand({ cmd, args }: CommandSpec, cwd: string, isQuiet = false): number {
  const stdio = isQuiet ? 'ignore' : 'inherit';
  const { status, error } = spawnSync(cmd, args, { cwd, stdio, shell: process.platform === 'win32' });
  if (error) console.error(`Could not start ${cmd}: ${error.message}`);
  return status ?? 1;
}

/** Format a command spec as a shell-friendly display string. */
export function formatCommand(spec: CommandSpec): string {
  return [spec.cmd, ...spec.args].join(' ');
}
