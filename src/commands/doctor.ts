import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import pc from 'picocolors';
import { header, printJson } from '../env.js';
import { otherFramework, readInstalledVersion } from '../resolve.js';

export type CheckLevel = 'ok' | 'warn' | 'error';

export interface DoctorCheck {
  id: string;
  level: CheckLevel;
  message: string;
  fix?: string;
}

export interface DoctorResult {
  ok: boolean;
  cwd: string;
  checks: DoctorCheck[];
  fixed: string[];
  summary: { ok: number; warn: number; error: number };
}

const LOCKSTEP_JS = [
  '@brishstack/signals',
  '@brishstack/js',
  '@brishstack/store',
  '@brishstack/web',
  '@brishstack/compiler',
];
const SKIP_DIRS = /^(\..*|node_modules|dist|build|coverage)$/;
const THEME_MARKER = /\/\*\s*bsui theme [\w-]+: start\s*\*\//;
const CSS_IMPORT = /@import\s+(?:url\()?["']@brishstack\/css["']/;

function parseMajor(version: string | undefined): number | undefined {
  if (!version) return undefined;
  const match = /(\d+)/.exec(version);
  return match ? Number(match[1]) : undefined;
}

function readJson<T>(filePath: string): T | undefined {
  if (!existsSync(filePath)) return undefined;
  try {
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

function findCssFiles(cwd: string, depth = 0): string[] {
  if (depth > 3 || !existsSync(cwd)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(cwd, { withFileTypes: true })) {
    const full = join(cwd, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.test(entry.name)) results.push(...findCssFiles(full, depth + 1));
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      results.push(full);
    }
  }
  return results;
}

function findViteConfig(cwd: string): string | undefined {
  for (const name of ['vite.config.ts', 'vite.config.js', 'vite.config.mts', 'vite.config.mjs']) {
    const full = join(cwd, name);
    if (existsSync(full)) return full;
  }
  return undefined;
}

function collectDeps(pkg: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}): Record<string, string> {
  return { ...pkg.dependencies, ...pkg.devDependencies };
}

function summarize(checks: DoctorCheck[]) {
  return {
    ok: checks.filter((c) => c.level === 'ok').length,
    warn: checks.filter((c) => c.level === 'warn').length,
    error: checks.filter((c) => c.level === 'error').length,
  };
}

/** Run BrishStack environment & project health checks. */
export function runDoctor(cwd: string, options: { fix?: boolean } = {}): DoctorResult {
  const checks: DoctorCheck[] = [];
  const fixed: string[] = [];

  // 1. Node.js version
  const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
  const deps = collectDeps(readJson<Parameters<typeof collectDeps>[0]>(join(cwd, 'package.json')) ?? {});
  const isPress = Boolean(deps['@brishstack/press']);
  const needed = isPress ? '22.12' : '22';
  if (major > 22 || (major === 22 && (!isPress || minor >= 12))) {
    checks.push({ id: 'node', level: 'ok', message: `Node.js ${process.versions.node}` });
  } else {
    checks.push({
      id: 'node',
      level: 'error',
      message: `Node.js ${process.versions.node} is older than required >= ${needed}`,
      fix: `Upgrade Node.js to version ${needed} or newer.`,
    });
  }

  // 2. package.json & @brishstack/* alignment
  const pkgPath = join(cwd, 'package.json');
  const pkg = readJson<{
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  }>(pkgPath);

  if (!pkg) {
    checks.push({
      id: 'package-json',
      level: 'warn',
      message: 'No package.json found in this directory',
      fix: 'Run inside a BrishStack project or scaffold one with: bstack create',
    });
    const summary = summarize(checks);
    return { ok: summary.error === 0, cwd, checks, fixed, summary };
  }

  const brishPkgs = Object.keys(deps)
    .filter((name) => name.startsWith('@brishstack/'))
    .sort();
  if (brishPkgs.length === 0) {
    checks.push({
      id: 'packages',
      level: 'warn',
      message: 'No @brishstack/* dependencies found in package.json',
      fix: 'Add packages with: bstack add',
    });
  } else {
    const installed = new Map<string, string>();
    for (const name of brishPkgs) {
      const ver = readInstalledVersion(name, cwd) ?? deps[name] ?? '';
      installed.set(name, ver);
    }

    const lockstepVersions = LOCKSTEP_JS.flatMap((name) => {
      const ver = installed.get(name);
      return ver === undefined ? [] : ([[name, ver]] as const);
    });
    const uniqueVersions = new Set(lockstepVersions.map(([, ver]) => ver));
    if (uniqueVersions.size > 1) {
      const details = lockstepVersions.map(([name, ver]) => `${name}@${ver}`).join(', ');
      checks.push({
        id: 'version-alignment',
        level: 'error',
        message: `Mismatched lockstep @brishstack/* js versions: ${details}`,
        fix: 'Run: bstack upgrade',
      });
    } else if (lockstepVersions.length > 0) {
      const firstVersion = lockstepVersions[0]?.[1] ?? '';
      checks.push({
        id: 'version-alignment',
        level: 'ok',
        message: `${lockstepVersions.length} lockstep js packages aligned (${firstVersion})`,
      });
    } else {
      checks.push({
        id: 'packages',
        level: 'ok',
        message: `Found ${brishPkgs.length} @brishstack/* package(s)`,
      });
    }
  }

  // 3. Vite version check
  const viteSpec = deps.vite;
  if (viteSpec) {
    const installedVite = readInstalledVersion('vite', cwd) ?? viteSpec;
    const major = parseMajor(installedVite);
    if (major !== undefined && major >= (isPress ? 8 : 5)) {
      checks.push({ id: 'vite', level: 'ok', message: `Vite ${installedVite}` });
    } else {
      checks.push({
        id: 'vite',
        level: 'warn',
        message: `Vite ${installedVite} may be too old (needed: ${isPress ? 8 : 5} or newer)`,
        fix: 'Upgrade Vite to a supported version.',
      });
    }
  }

  // 4. tsconfig.json JSX config check (+ safe --fix)
  const usesJsx = Boolean(deps['@brishstack/compiler']);
  const tsconfigPath = join(cwd, 'tsconfig.json');
  if (usesJsx) {
    if (!existsSync(tsconfigPath)) {
      checks.push({
        id: 'tsconfig',
        level: 'warn',
        message: 'No tsconfig.json found (needed for JSX types)',
        fix: 'Run: npm install -D @brishstack/tsconfig, and make a tsconfig.json with { "extends": "@brishstack/tsconfig" }.',
      });
    } else {
      const tsconfig = readJson<{ extends?: string | string[]; compilerOptions?: Record<string, unknown> }>(
        tsconfigPath,
      );
      if (!tsconfig) {
        checks.push({
          id: 'tsconfig',
          level: 'warn',
          message: 'Could not parse tsconfig.json (may contain comments or trailing commas)',
        });
      } else {
        const opts = tsconfig.compilerOptions ?? {};
        const isPreset = [tsconfig.extends].flat().some((name) => name?.startsWith('@brishstack/tsconfig'));
        const importSource = opts.jsxImportSource ?? (isPreset ? '@brishstack/js' : undefined);
        const jsx = opts.jsx ?? (isPreset ? 'react-jsx' : undefined);
        if (importSource === '@brishstack/js' && (jsx === 'preserve' || jsx === 'react-jsx')) {
          checks.push({ id: 'tsconfig', level: 'ok', message: 'tsconfig.json JSX configured for @brishstack/js' });
        } else if (options.fix) {
          const next = {
            ...tsconfig,
            compilerOptions: {
              ...opts,
              jsx: jsx === 'preserve' || jsx === 'react-jsx' ? jsx : 'preserve',
              jsxImportSource: '@brishstack/js',
            },
          };
          writeFileSync(tsconfigPath, `${JSON.stringify(next, null, 2)}\n`);
          fixed.push('tsconfig.json: set compilerOptions.jsxImportSource="@brishstack/js"');
          checks.push({
            id: 'tsconfig',
            level: 'ok',
            message: 'Fixed tsconfig.json JSX config for @brishstack/js',
          });
        } else {
          checks.push({
            id: 'tsconfig',
            level: 'error',
            message: `tsconfig.json has jsxImportSource=${JSON.stringify(importSource)} (expected "@brishstack/js")`,
            fix: 'Run: bstack doctor --fix',
          });
        }
      }
    }
  }

  // 5. Vite config plugins check
  const viteConfigPath = findViteConfig(cwd);
  if (viteConfigPath) {
    const content = readFileSync(viteConfigPath, 'utf8');
    const rel = relative(cwd, viteConfigPath);
    const missingPlugins: string[] = [];
    if (deps['@brishstack/css'] && !content.includes('@brishstack/css/vite')) {
      missingPlugins.push('@brishstack/css/vite');
    }
    if (deps['@brishstack/compiler'] && !content.includes('@brishstack/compiler/vite')) {
      missingPlugins.push('@brishstack/compiler/vite');
    }
    if (missingPlugins.length > 0) {
      checks.push({
        id: 'vite-plugins',
        level: 'warn',
        message: `${rel} is missing plugin(s): ${missingPlugins.join(', ')}`,
        fix: `Register ${missingPlugins.join(' and ')} in ${rel}.`,
      });
    } else {
      checks.push({ id: 'vite-plugins', level: 'ok', message: `${rel} plugins look good` });
    }
  }

  // 6. CSS theme markers check
  if (deps['@brishstack/css'] || deps['@brishstack/ui']) {
    const cssFiles = findCssFiles(cwd);
    const contents = cssFiles.map((file) => readFileSync(file, 'utf8'));
    const hasCssImport = contents.some((text) => CSS_IMPORT.test(text));
    const hasTheme = contents.some((text) => text.includes('@brishstack/ui/theme.css') || THEME_MARKER.test(text));

    if (!hasCssImport && deps['@brishstack/css']) {
      checks.push({
        id: 'css-import',
        level: 'warn',
        message: 'No stylesheet contains @import "@brishstack/css"',
        fix: 'Add @import "@brishstack/css"; to your main stylesheet.',
      });
    } else if (hasCssImport) {
      checks.push({ id: 'css-import', level: 'ok', message: 'Found @import "@brishstack/css" in stylesheet' });
    }

    if (deps['@brishstack/ui']) {
      if (hasTheme) {
        checks.push({ id: 'ui-theme', level: 'ok', message: 'Found the theme of @brishstack/ui in a stylesheet' });
      } else {
        checks.push({
          id: 'ui-theme',
          level: 'warn',
          message: 'No stylesheet has the theme of @brishstack/ui',
          fix: 'Run: bstack theme init',
        });
      }
    }
  }

  // 7. `primitives` and `router` have parts for other frameworks, `ui` has not
  const framework = otherFramework(cwd);
  if (framework && deps['@brishstack/ui'])
    checks.push({
      id: 'framework',
      level: 'warn',
      message: `@brishstack/ui does not go inside ${framework} components`,
      fix: `Take @brishstack/primitives there. It has parts for ${framework}.`,
    });

  const summary = summarize(checks);
  return { ok: summary.error === 0, cwd, checks, fixed, summary };
}

const USAGE = `${header('doctor')}

Usage: bstack doctor [--fix] [--json]

Checks Node/Vite versions, @brishstack/* lockstep alignment,
tsconfig.json JSX settings, Vite plugins, and CSS theme markers.

Options:
  --fix   Apply safe automatic fixes (e.g. tsconfig.json JSX config)
  --json  Output structured JSON`;

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      fix: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const result = runDoctor(cwd, { fix: Boolean(values.fix) });
  if (values.json) {
    printJson(result);
    return result.ok ? 0 : 1;
  }

  console.log(header('doctor'));
  console.log('');
  for (const check of result.checks) {
    const icon = check.level === 'ok' ? pc.green('✓') : check.level === 'warn' ? pc.yellow('!') : pc.red('✗');
    console.log(`  ${icon} ${check.message}`);
    if (check.fix) console.log(`    ${pc.dim(check.fix)}`);
  }
  if (result.fixed.length > 0) {
    console.log('');
    console.log(pc.green(`Applied ${result.fixed.length} fix(es):`));
    for (const item of result.fixed) console.log(`  • ${item}`);
  }
  console.log('');
  const { ok, warn, error } = result.summary;
  console.log(pc.dim(`${ok} ok, ${warn} warning(s), ${error} error(s)`));
  return result.ok ? 0 : 1;
}
