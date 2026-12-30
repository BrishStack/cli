import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectPM, formatCommand, installCommand } from './pm.js';

export interface PackageTarget {
  /** Package name, e.g. `@brishstack/ui`. */
  pkg: string;
  /** Name of its command, e.g. `bsui`. */
  bin: string;
  /** Whether a project needs it only while it is built. */
  dev: boolean;
}

export const KNOWN_CLIS = {
  ui: { pkg: '@brishstack/ui', bin: 'bsui', dev: false },
  css: { pkg: '@brishstack/css', bin: 'bscss', dev: false },
  press: { pkg: '@brishstack/press', bin: 'bspress', dev: true },
  compile: { pkg: '@brishstack/compiler', bin: 'bsc', dev: true },
} as const satisfies Record<string, PackageTarget>;

export type ForwardTarget = keyof typeof KNOWN_CLIS;

export interface PackageJson {
  version?: string;
  bin?: Record<string, string>;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const HERE = dirname(fileURLToPath(import.meta.url));

/** Reads a `package.json`. Gives nothing when it is missing or broken. */
export function readPackageJson(dir: string): PackageJson | undefined {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as PackageJson;
  } catch {
    return undefined;
  }
}

/** What a project names itself: its dependencies of both kinds. */
export function readDeps(cwd: string): Record<string, string> {
  const pkg = readPackageJson(cwd);
  return { ...pkg?.dependencies, ...pkg?.devDependencies };
}

/** The other frameworks that `primitives` and `router` have parts for. `js` and `ui` do not go inside them. */
const FRAMEWORKS = ['react', 'preact', 'vue', 'solid-js', 'svelte', '@angular/core'];
export const otherFramework = (cwd: string): string | undefined =>
  FRAMEWORKS.find((name) => Object.hasOwn(readDeps(cwd), name));

/** The folder of an installed package, looked for in `node_modules` here and in every folder above, as Node does. */
export function packageDir(pkg: string, from: string): string | undefined {
  for (let dir = from; ; dir = dirname(dir)) {
    const found = join(dir, 'node_modules', pkg);
    if (existsSync(join(found, 'package.json'))) return found;
    if (dir === dirname(dir)) return undefined;
  }
}

/** The script behind the command of a package: that of the project, else one installed beside this CLI. */
export function resolveCliEntry(
  { pkg, bin }: PackageTarget,
  cwd: string = process.cwd(),
): { entryPath: string; source: 'project' | 'global' | 'none' } {
  for (const [source, from] of [
    ['project', cwd],
    ['global', HERE],
  ] as const) {
    const dir = packageDir(pkg, from);
    const file = dir && readPackageJson(dir)?.bin?.[bin];
    if (file && existsSync(join(dir, file))) return { entryPath: join(dir, file), source };
  }
  return { entryPath: '', source: 'none' };
}

/** The installed version of a package, if it is there. */
export function readInstalledVersion(pkg: string, cwd: string = process.cwd()): string | undefined {
  const dir = packageDir(pkg, cwd);
  return dir && readPackageJson(dir)?.version;
}

/**
 * Runs the command of another package, and gives its exit code. One that is not installed is never fetched by its
 * name: on npm, `bscss` and `bsc` are the packages of other people.
 */
export function runTargetCli(
  target: PackageTarget,
  args: string[],
  cwd: string = process.cwd(),
  isQuiet = false,
): number {
  const { entryPath } = resolveCliEntry(target, cwd);
  if (!entryPath) {
    const install = formatCommand(installCommand(detectPM(cwd), [target.pkg], target.dev));
    console.error(`${target.pkg} is not installed here. Add it with: ${install}`);
    return 1;
  }
  return spawnSync(process.execPath, [entryPath, ...args], { cwd, stdio: isQuiet ? 'ignore' : 'inherit' }).status ?? 1;
}
