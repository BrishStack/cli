import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { confirm, isCancel } from '@clack/prompts';
import pc from 'picocolors';
import { header, isInteractive, printJson } from '../env.js';
import { type CommandSpec, detectPM, formatCommand, type PackageManager, upgradeCommand } from '../pm.js';
import { readInstalledVersion } from '../resolve.js';

export interface UpgradePackage {
  name: string;
  spec: string;
  installed?: string;
  kind: 'dependencies' | 'devDependencies';
}

export interface UpgradePlan {
  pm: PackageManager;
  packages: UpgradePackage[];
  commands: CommandSpec[];
}

/** Build a lockstep upgrade plan for all installed `@brishstack/*` packages. */
export function buildUpgradePlan(cwd: string): UpgradePlan {
  const pm = detectPM(cwd);
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) {
    return { pm, packages: [], commands: [] };
  }

  let pkg: {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as typeof pkg;
  } catch {
    return { pm, packages: [], commands: [] };
  }

  const packages: UpgradePackage[] = [];
  const prodNames: string[] = [];
  const devNames: string[] = [];

  for (const [name, spec] of Object.entries(pkg.dependencies ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!name.startsWith('@brishstack/')) continue;
    packages.push({ name, spec, installed: readInstalledVersion(name, cwd), kind: 'dependencies' });
    prodNames.push(name);
  }
  for (const [name, spec] of Object.entries(pkg.devDependencies ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!name.startsWith('@brishstack/')) continue;
    packages.push({ name, spec, installed: readInstalledVersion(name, cwd), kind: 'devDependencies' });
    devNames.push(name);
  }

  const commands: CommandSpec[] = [];
  if (prodNames.length > 0) commands.push(upgradeCommand(pm, prodNames));
  if (devNames.length > 0) commands.push(upgradeCommand(pm, devNames));

  return { pm, packages, commands };
}

const USAGE = `${header('upgrade')}

Usage: bstack upgrade [--check] [--yes] [--json]

Creates a lockstep upgrade plan for all @brishstack/* packages
using the detected package manager. Never mutates without --yes
or interactive confirmation.

Options:
  --check    Print the upgrade plan without modifying anything
  --yes, -y  Run the upgrade without prompting
  --json     Output structured JSON (implies --check)`;

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      check: { type: 'boolean', default: false },
      yes: { type: 'boolean', short: 'y', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const plan = buildUpgradePlan(cwd);
  if (values.json) {
    printJson({
      pm: plan.pm,
      packages: plan.packages,
      commands: plan.commands.map(formatCommand),
    });
    return 0;
  }

  console.log(header('upgrade'));
  console.log('');
  if (plan.packages.length === 0) {
    console.log(pc.dim('No @brishstack/* packages found in package.json.'));
    return 0;
  }

  console.log(`Detected package manager: ${pc.bold(plan.pm)}`);
  console.log(`Packages to upgrade (${plan.packages.length}):`);
  for (const pkg of plan.packages) {
    const versionLabel = pkg.installed ? `${pkg.spec} (installed: ${pkg.installed})` : pkg.spec;
    const tag = pkg.kind === 'devDependencies' ? pc.dim(' [dev]') : '';
    console.log(`  • ${pc.cyan(pkg.name)} ${pc.dim(versionLabel)}${tag}`);
  }
  console.log('');
  console.log('Commands:');
  for (const spec of plan.commands) {
    console.log(`  ${pc.bold('$')} ${formatCommand(spec)}`);
  }

  if (values.check) return 0;

  let shouldRun = Boolean(values.yes);
  if (!shouldRun) {
    if (!isInteractive({ json: Boolean(values.json) })) {
      console.log('');
      console.log(pc.dim('Non-interactive mode: pass --yes to execute these commands.'));
      return 0;
    }
    const answer = await confirm({
      message: `Run lockstep upgrade with ${plan.pm}?`,
      initialValue: false,
    });
    if (isCancel(answer) || !answer) {
      console.log(pc.dim('Upgrade cancelled.'));
      return 0;
    }
    shouldRun = true;
  }

  if (shouldRun) {
    for (const spec of plan.commands) {
      const result = spawnSync(spec.cmd, spec.args, { cwd, stdio: 'inherit' });
      if ((result.status ?? 1) !== 0) return result.status ?? 1;
    }
  }
  return 0;
}
