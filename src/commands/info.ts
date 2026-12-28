import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pc from 'picocolors';
import { header, printJson, readCommonFlags } from '../env.js';
import { detectPM } from '../pm.js';
import { KNOWN_CLIS, readInstalledVersion, resolveCliEntry } from '../resolve.js';

const ALL_PACKAGES = [
  '@brishstack/js',
  '@brishstack/signals',
  '@brishstack/store',
  '@brishstack/web',
  '@brishstack/compiler',
  '@brishstack/css',
  '@brishstack/primitives',
  '@brishstack/icons',
  '@brishstack/ui',
  '@brishstack/router',
  '@brishstack/press',
] as const;

export interface InfoReport {
  node: string;
  platform: string;
  arch: string;
  cwd: string;
  packageManager: string;
  installed: Record<string, string>;
  clis: Record<string, { bin: string; source: string; path: string }>;
}

/** Collect environment, package manager, installed `@brishstack/*` versions, and resolved CLI sources. */
export function collectInfo(cwd: string = process.cwd()): InfoReport {
  const installed: Record<string, string> = {};
  const pkgPath = join(cwd, 'package.json');
  let declared: Record<string, string> = {};
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      declared = { ...pkg.dependencies, ...pkg.devDependencies };
    } catch {
      // Ignore invalid package.json.
    }
  }
  for (const name of ALL_PACKAGES) {
    const version = readInstalledVersion(name, cwd) ?? declared[name];
    if (version) installed[name] = version;
  }

  const clis: InfoReport['clis'] = {};
  for (const [key, target] of Object.entries(KNOWN_CLIS)) {
    const resolved = resolveCliEntry(target, cwd);
    clis[key] = { bin: target.bin, source: resolved.source, path: resolved.entryPath };
  }

  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cwd,
    packageManager: detectPM(cwd),
    installed,
    clis,
  };
}

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const flags = readCommonFlags(argv);
  if (flags.help) {
    console.log(`${header('info')}\n\nUsage: brishstack info [--json]`);
    return 0;
  }

  const report = collectInfo(cwd);
  if (flags.json) {
    printJson(report);
    return 0;
  }

  console.log(header('environment'));
  console.log(`  Node:            ${report.node}`);
  console.log(`  Platform:        ${report.platform} (${report.arch})`);
  console.log(`  Package manager: ${pc.cyan(report.packageManager)}`);
  console.log(`  Folder:          ${report.cwd}`);

  const entries = Object.entries(report.installed);
  console.log(`\n${pc.bold('Installed @brishstack/* packages')}`);
  if (entries.length === 0) console.log(pc.dim('  (none in this folder)'));
  else for (const [name, version] of entries) console.log(`  ${name.padEnd(24)} ${pc.green(version)}`);

  console.log(`\n${pc.bold('Tool CLIs')}`);
  for (const [key, info] of Object.entries(report.clis)) {
    const status = info.source === 'none' ? pc.dim('not found') : pc.green(info.source);
    console.log(`  ${key.padEnd(8)} (${info.bin.padEnd(7)})  ${status}`);
  }
  return 0;
}
