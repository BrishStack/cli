import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { detectPM, formatCommand, runBinCommand } from './pm.js';

export interface PackageTarget {
  /** Package name, e.g. `@brishstack/ui`. */
  pkg: string;
  /** Binary name, e.g. `bsui`. */
  bin: string;
  /** Relative sibling folder name inside BrishStack monorepo parent directory. */
  sibling: string;
  /** Relative path to built CLI entry from package root. */
  entry: string;
}

export const KNOWN_CLIS = {
  ui: { pkg: '@brishstack/ui', bin: 'bsui', sibling: 'ui', entry: 'dist/cli/index.js' },
  css: { pkg: '@brishstack/css', bin: 'bscss', sibling: 'css', entry: 'dist/cli.js' },
  press: { pkg: '@brishstack/press', bin: 'bspress', sibling: 'press', entry: 'dist/cli.js' },
  compile: { pkg: '@brishstack/compiler', bin: 'bsc', sibling: 'js/packages/compiler', entry: 'dist/cli.js' },
} as const satisfies Record<string, PackageTarget>;

export type ForwardTarget = keyof typeof KNOWN_CLIS;

export interface ResolvedCli {
  entryPath: string;
  source: 'local-node-modules' | 'sibling' | 'none';
}

const CLI_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Find the built CLI entry in `cwd/node_modules` first, then sibling BrishStack repos. */
export function resolveCliEntry(target: PackageTarget, cwd: string = process.cwd()): ResolvedCli {
  const local = join(cwd, 'node_modules', ...target.pkg.split('/'), target.entry);
  if (existsSync(local)) return { entryPath: local, source: 'local-node-modules' };

  const sibling = resolve(CLI_ROOT, '..', target.sibling, target.entry);
  if (existsSync(sibling)) return { entryPath: sibling, source: 'sibling' };

  return { entryPath: '', source: 'none' };
}

/** Resolve a sibling/local data file (for example `icons/icons.json`). */
export function resolvePackageFile(
  pkg: string,
  siblingPath: string,
  relFile: string,
  cwd: string = process.cwd(),
): string | undefined {
  const local = join(cwd, 'node_modules', ...pkg.split('/'), relFile);
  if (existsSync(local)) return local;

  const sibling = resolve(CLI_ROOT, '..', siblingPath, relFile);
  if (existsSync(sibling)) return sibling;

  return undefined;
}

/** Read the installed version of a `@brishstack/*` package from `cwd/node_modules`, if present. */
export function readInstalledVersion(pkg: string, cwd: string = process.cwd()): string | undefined {
  const pkgJson = join(cwd, 'node_modules', ...pkg.split('/'), 'package.json');
  if (!existsSync(pkgJson)) return undefined;
  try {
    return (JSON.parse(readFileSync(pkgJson, 'utf8')) as { version?: string }).version;
  } catch {
    return undefined;
  }
}

export interface RunTargetOptions {
  cwd?: string;
  /** Prefer spawning the resolved entry instead of importing `runCli()`. */
  spawnOnly?: boolean;
  stdout?: (text: string) => void;
}

/** Run a sibling/local `@brishstack/*` CLI programmatically via `runCli()` when exported, or spawn it. */
export async function runTargetCli(
  target: PackageTarget,
  args: string[],
  options: RunTargetOptions = {},
): Promise<number> {
  const cwd = options.cwd ?? process.cwd();
  const print = options.stdout ?? ((text: string) => console.log(text));
  const resolved = resolveCliEntry(target, cwd);

  if (resolved.source !== 'none') {
    if (!options.spawnOnly) {
      try {
        const mod = (await import(pathToFileURL(resolved.entryPath).href)) as {
          runCli?: (
            argv: string[],
            opts?: { cwd?: string; print?: (text: string) => void },
          ) => Promise<number> | number;
        };
        if (typeof mod.runCli === 'function') {
          return await mod.runCli(args, { cwd, print });
        }
      } catch {
        // Fall through to spawning the entry directly.
      }
    }
    const result = spawnSync(process.execPath, [resolved.entryPath, ...args], {
      cwd,
      stdio: 'inherit',
    });
    return result.status ?? 1;
  }

  const pm = detectPM(cwd);
  const spec = runBinCommand(pm, target.bin, args);
  const result = spawnSync(spec.cmd, spec.args, { cwd, stdio: 'inherit' });
  if (result.error) {
    print(`Could not find ${target.pkg} (${target.bin}). Install it or run: ${formatCommand(spec)}`);
    return 1;
  }
  return result.status ?? 1;
}
