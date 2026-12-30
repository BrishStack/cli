import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { cancel, confirm, intro, isCancel, multiselect, outro, select, text } from '@clack/prompts';
import pc from 'picocolors';
import { header, isInteractive, printJson, readCommonFlags } from '../env.js';
import { detectPM, formatCommand, installCommand, type PackageManager, runCommand } from '../pm.js';
import { KNOWN_CLIS, otherFramework, runTargetCli } from '../resolve.js';

export interface CatalogEntry {
  name: string;
  alias: string;
  hint: string;
  dev?: boolean;
}

export const PACKAGE_CATALOG: readonly CatalogEntry[] = [
  { name: '@brishstack/js', alias: 'js', hint: 'Core reactive runtime & JSX' },
  { name: '@brishstack/web', alias: 'web', hint: 'DOM renderer & SSR helpers' },
  { name: '@brishstack/signals', alias: 'signals', hint: 'Signals alone, for any code' },
  { name: '@brishstack/store', alias: 'store', hint: 'State shared by many components' },
  { name: '@brishstack/router', alias: 'router', hint: 'Typed routes; also for React, Vue and others' },
  { name: '@brishstack/css', alias: 'css', hint: 'Utility CSS engine & Vite plugin' },
  { name: '@brishstack/ui', alias: 'ui', hint: '84 themed accessible UI components' },
  {
    name: '@brishstack/primitives',
    alias: 'primitives',
    hint: 'Behaviour without a look; also for React, Vue and others',
  },
  { name: '@brishstack/icons', alias: 'icons', hint: '304 icons + 32 brand logos' },
  { name: '@brishstack/press', alias: 'press', hint: 'Static Markdown docs generator', dev: true },
  { name: '@brishstack/compiler', alias: 'compiler', hint: 'JSX compiler & Vite plugin', dev: true },
  { name: '@brishstack/tsconfig', alias: 'tsconfig', hint: 'TypeScript settings', dev: true },
];

export interface WiringChange {
  file: string;
  description: string;
  before: string;
  after: string;
}

const ALIAS_MAP = new Map<string, CatalogEntry>(PACKAGE_CATALOG.map((entry) => [entry.alias, entry]));
const NAME_MAP = new Map<string, CatalogEntry>(PACKAGE_CATALOG.map((entry) => [entry.name, entry]));

const HELP = `${header('add')}

Usage:
  brishstack add [packages or ui components...] [options]

Examples:
  brishstack add router
  brishstack add @brishstack/ui icons
  brishstack add button date-picker      # forwarded to bsui add
  brishstack add ui/dialog --dry-run

Options:
  -q, --filter <text>   Filter interactive picker options
  --dry-run             Preview changes without installing or writing files
  --no-install          Skip package installation (config wiring only)
  --no-wire             Skip config auto-wiring (install only)
  -y, --yes             Accept changes without prompting
  --json                Output machine-readable JSON
  -h, --help            Show this help
`;

/** Split positional arguments into BrishStack packages vs UI component names. */
export function classifyTargets(items: string[]): {
  packages: string[];
  devPackages: string[];
  uiComponents: string[];
} {
  const packages: string[] = [];
  const devPackages: string[] = [];
  const uiComponents: string[] = [];

  for (const raw of items) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const byName = NAME_MAP.get(trimmed);
    const byAlias = ALIAS_MAP.get(trimmed);
    const entry = byName ?? byAlias;
    if (entry) {
      if (entry.dev) devPackages.push(entry.name);
      else packages.push(entry.name);
      continue;
    }
    if (trimmed.startsWith('@brishstack/')) {
      packages.push(trimmed);
      continue;
    }
    if (trimmed.startsWith('ui/')) {
      uiComponents.push(trimmed.slice(3));
      continue;
    }
    uiComponents.push(trimmed);
  }

  return {
    packages: [...new Set(packages)],
    devPackages: [...new Set(devPackages)],
    uiComponents: [...new Set(uiComponents)],
  };
}

function findCssEntry(cwd: string): string | undefined {
  for (const rel of ['src/app.css', 'src/index.css', 'src/styles.css', 'app.css']) {
    if (existsSync(join(cwd, rel))) return rel;
  }
  return undefined;
}

function findViteConfig(cwd: string): string | undefined {
  for (const rel of ['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']) {
    if (existsSync(join(cwd, rel))) return rel;
  }
  return undefined;
}

/** What an app imports from itself beside a package. pnpm and Yarn want each of those named. */
const BESIDE: Record<string, string[]> = {
  '@brishstack/ui': ['css', 'icons', 'js', 'primitives', 'signals', 'web'],
  '@brishstack/primitives': ['js', 'signals', 'web'],
  '@brishstack/web': ['js', 'signals'],
  '@brishstack/js': ['signals'],
};
export function withNeighbours(packages: string[], pm: PackageManager, isOther: boolean): string[] {
  if (pm === 'npm' || pm === 'bun' || isOther) return packages;
  return [...new Set(packages.flatMap((name) => [name, ...(BESIDE[name] ?? []).map((each) => `@brishstack/${each}`)]))];
}

/** Adds a plugin to a Vite config with a plain list of them. Gives nothing when it has another form. */
function addPlugin(text: string, line: string, call: string): string | undefined {
  const list = /plugins\s*:\s*\[/;
  if (!list.test(text)) return undefined;
  return `${line}\n${text.replace(list, (start) => `${start}${call}, `).replace(/, (?=\s*\])/, '')}`;
}

/** Plan safe config auto-wiring changes without touching disk. */
export function planConfigWiring(cwd: string, installedPackages: string[]): WiringChange[] {
  const pkgSet = new Set(installedPackages);
  const changes: WiringChange[] = [];

  const isOther = otherFramework(cwd) !== undefined;
  if (!isOther && ['js', 'ui', 'primitives', 'compiler'].some((name) => pkgSet.has(`@brishstack/${name}`))) {
    const tsPath = join(cwd, 'tsconfig.json');
    if (existsSync(tsPath)) {
      const before = readFileSync(tsPath, 'utf8');
      try {
        const parsed = JSON.parse(before) as { compilerOptions?: Record<string, unknown> };
        const opts = parsed.compilerOptions ?? {};
        const isPreset = String((parsed as { extends?: unknown }).extends ?? '').includes('@brishstack/tsconfig');
        const isSet = opts.jsxImportSource === '@brishstack/js' && ['preserve', 'react-jsx'].includes(String(opts.jsx));
        if (!isSet && !(isPreset && opts.jsxImportSource === undefined && opts.jsx === undefined)) {
          const next = {
            ...parsed,
            compilerOptions: {
              ...opts,
              jsx: 'preserve',
              jsxImportSource: '@brishstack/js',
            },
          };
          const after = `${JSON.stringify(next, null, 2)}\n`;
          if (after !== before) {
            changes.push({
              file: 'tsconfig.json',
              description: 'Set jsx: "preserve" and jsxImportSource: "@brishstack/js"',
              before,
              after,
            });
          }
        }
      } catch {
        // Skip non-JSON (e.g. JSONC with comments) safely.
      }
    }
  }

  const plugins = [
    ...(pkgSet.has('@brishstack/css') || pkgSet.has('@brishstack/ui')
      ? [["import { brishstackCss } from '@brishstack/css/vite';", 'brishstackCss()', '@brishstack/css/vite'] as const]
      : []),
    ...(pkgSet.has('@brishstack/compiler') && !isOther
      ? [["import brishstack from '@brishstack/compiler/vite';", 'brishstack()', '@brishstack/compiler/vite'] as const]
      : []),
  ];
  const viteRel = findViteConfig(cwd);
  if (viteRel && plugins.length > 0) {
    const before = readFileSync(join(cwd, viteRel), 'utf8');
    const missing = plugins.filter(([, , entry]) => !before.includes(entry));
    const after = missing.reduce<string | undefined>(
      (text, [line, call]) => text && addPlugin(text, line, call),
      before,
    );
    if (after && after !== before)
      changes.push({ file: viteRel, description: `Add ${missing.map(([, , e]) => e).join(' and ')}`, before, after });
  }

  if (pkgSet.has('@brishstack/css') || pkgSet.has('@brishstack/ui')) {
    const cssRel = findCssEntry(cwd);
    if (cssRel) {
      const before = readFileSync(join(cwd, cssRel), 'utf8');
      const linesToAdd: string[] = [];
      if (!/@import [^\n]*@brishstack\/css/.test(before)) {
        linesToAdd.push('@import "@brishstack/css";');
      }
      if (pkgSet.has('@brishstack/ui') && !before.includes('@brishstack/ui/theme.css')) {
        linesToAdd.push('@import "@brishstack/ui/theme.css";');
      }
      if (linesToAdd.length > 0) {
        // What `ui` changes in the theme comes after `css`.
        const css = /^@import [^\n]*@brishstack\/css[^\n]*\n?/m.exec(before);
        const at = css ? css.index + css[0].length : 0;
        const after = `${before.slice(0, at)}${linesToAdd.join('\n')}\n${before.slice(at)}`;
        changes.push({
          file: cssRel,
          description: `Add CSS import(s): ${linesToAdd.join(' ')}`,
          before,
          after,
        });
      }
    }
  }

  return changes;
}

/** Apply planned wiring changes to disk. */
export function applyWiringChanges(cwd: string, changes: WiringChange[]): void {
  for (const change of changes) {
    writeFileSync(join(cwd, change.file), change.after, 'utf8');
  }
}

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const common = readCommonFlags(argv);
  if (common.help) {
    console.log(HELP);
    return 0;
  }

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: false,
      options: {
        filter: { type: 'string', short: 'q' },
        'dry-run': { type: 'boolean', default: false },
        'no-install': { type: 'boolean', default: false },
        'no-wire': { type: 'boolean', default: false },
        yes: { type: 'boolean', short: 'y', default: false },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }

  const interactive = isInteractive(common) && !common.yes;
  const dryRun = Boolean(parsed.values['dry-run']);
  const doInstall = !parsed.values['no-install'];
  const doWire = !parsed.values['no-wire'];
  const filter = ((parsed.values.filter as string | undefined) ?? '').trim().toLowerCase();

  let rawTargets = [...parsed.positionals];

  if (rawTargets.length === 0) {
    if (!interactive) {
      const msg =
        'No packages or components specified. Pass names (e.g. `brishstack add router`) or run interactively.';
      if (common.json) printJson({ ok: false, error: msg });
      else console.error(msg);
      return 1;
    }

    intro(header('Add packages or UI components'));
    const mode = await select<'packages' | 'ui'>({
      message: 'What do you want to add?',
      options: [
        { value: 'packages', label: '@brishstack/* packages', hint: 'router, ui, primitives, icons, css, press...' },
        { value: 'ui', label: 'UI component source (bsui add)', hint: 'Copy editable components into your project' },
      ],
    });
    if (isCancel(mode)) {
      cancel('Cancelled.');
      return 1;
    }

    if (mode === 'ui') {
      const names = await text({
        message: 'Which components? For example: button date-picker',
        validate: (value) => (value?.trim() ? undefined : 'Please enter a name.'),
      });
      if (isCancel(names)) {
        cancel('Cancelled.');
        return 1;
      }
      return runTargetCli(KNOWN_CLIS.ui, ['add', ...names.trim().split(/[\s,]+/)], cwd);
    }

    const candidates = filter
      ? PACKAGE_CATALOG.filter(
          (entry) =>
            entry.name.toLowerCase().includes(filter) ||
            entry.alias.toLowerCase().includes(filter) ||
            entry.hint.toLowerCase().includes(filter),
        )
      : PACKAGE_CATALOG;

    if (candidates.length === 0) {
      cancel(`No packages match "${filter}".`);
      return 1;
    }

    const picked = await multiselect<string>({
      message: 'Select packages to add',
      options: candidates.map((entry) => ({
        value: entry.name,
        label: entry.name,
        hint: entry.hint,
      })),
    });
    if (isCancel(picked) || picked.length === 0) {
      cancel('Cancelled.');
      return 1;
    }
    rawTargets = picked;
  }

  const { packages: named, devPackages, uiComponents } = classifyTargets(rawTargets);
  const pm = detectPM(cwd);
  const framework = otherFramework(cwd);
  const packages = withNeighbours(named, pm, framework !== undefined);
  const allPackages = [...packages, ...devPackages];
  const alone = named.filter((name) => name === '@brishstack/ui' || name === '@brishstack/js');
  if (framework && alone.length > 0)
    console.error(pc.yellow(`This project has ${framework}. ${alone.join(' and ')} do not go inside its components.`));
  const wiring = doWire ? planConfigWiring(cwd, allPackages) : [];

  if (interactive && !dryRun && (allPackages.length > 0 || wiring.length > 0)) {
    const lines = [
      ...(packages.length ? [`Install: ${packages.join(', ')}`] : []),
      ...(devPackages.length ? [`Install (dev): ${devPackages.join(', ')}`] : []),
      ...(uiComponents.length ? [`UI components: ${uiComponents.join(', ')}`] : []),
      ...wiring.map((w) => `Update ${w.file}: ${w.description}`),
    ];
    console.log(pc.dim(lines.map((l) => `  • ${l}`).join('\n')));
    const ok = await confirm({ message: 'Apply these changes?', initialValue: true });
    if (isCancel(ok) || !ok) {
      cancel('Cancelled.');
      return 1;
    }
  }

  let installed = false;
  if (!dryRun && doInstall && (packages.length > 0 || devPackages.length > 0)) {
    let ok = true;
    if (packages.length > 0) {
      const spec = installCommand(pm, packages, false);
      ok = ok && runCommand(spec, cwd, common.json) === 0;
    }
    if (devPackages.length > 0) {
      const spec = installCommand(pm, devPackages, true);
      ok = ok && runCommand(spec, cwd, common.json) === 0;
    }
    installed = ok;
    if (!ok) {
      if (common.json) printJson({ ok, error: 'The install failed.', packages, devPackages });
      else console.error(pc.red('The install failed, so nothing else was changed.'));
      return 1;
    }
  }

  if (!dryRun && doWire && wiring.length > 0) {
    applyWiringChanges(cwd, wiring);
  }

  let uiExitCode = 0;
  if (!dryRun && uiComponents.length > 0) {
    const uiArgs = ['add', ...uiComponents, ...(common.yes || !interactive ? ['--yes'] : [])];
    uiExitCode = runTargetCli(KNOWN_CLIS.ui, uiArgs, cwd, common.json);
  }

  if (common.json) {
    printJson({
      ok: uiExitCode === 0,
      dryRun,
      pm,
      packages,
      devPackages,
      uiComponents,
      installed,
      wiring: wiring.map(({ file, description }) => ({ file, description })),
    });
    return uiExitCode;
  }

  if (dryRun) {
    console.log(header('Dry run — no files written'));
    if (packages.length) console.log(`  Would run: ${formatCommand(installCommand(pm, packages, false))}`);
    if (devPackages.length) console.log(`  Would run: ${formatCommand(installCommand(pm, devPackages, true))}`);
    if (uiComponents.length) console.log(`  Would run: bsui add ${uiComponents.join(' ')}`);
    for (const w of wiring) console.log(`  Would update ${w.file}: ${w.description}`);
  } else if (interactive) {
    outro('Done.');
  } else {
    console.log(header('Updated project'));
    for (const w of wiring) console.log(`  Updated ${w.file}: ${w.description}`);
  }

  return uiExitCode;
}
