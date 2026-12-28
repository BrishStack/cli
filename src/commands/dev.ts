import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import pc from 'picocolors';
import { header, isInteractive, printJson } from '../env.js';
import { type CommandSpec, detectPM, formatCommand, runBinCommand } from '../pm.js';
import { KNOWN_CLIS, runTargetCli } from '../resolve.js';

export type ProjectType = 'docs' | 'app' | 'css' | 'unknown';

export type DevShortcutKey = 'o' | 'a' | 't' | 'i' | 'd' | 'c' | 'r' | '?' | 'q';

export interface DevShortcut {
  key: DevShortcutKey;
  label: string;
}

export const DEV_SHORTCUTS: readonly DevShortcut[] = [
  { key: 'o', label: 'open' },
  { key: 'a', label: 'add' },
  { key: 't', label: 'theme' },
  { key: 'i', label: 'icons' },
  { key: 'd', label: 'doctor' },
  { key: 'c', label: 'CSS' },
  { key: 'r', label: 'restart' },
  { key: '?', label: 'help' },
  { key: 'q', label: 'quit' },
];

export interface DevOptions {
  port?: string;
  host?: string;
  open: boolean;
  help: boolean;
  json: boolean;
}

const PRESS_CONFIGS = ['press.config.ts', 'press.config.js', 'press.config.mjs', 'press.config.cjs'];
const VITE_CONFIGS = ['vite.config.ts', 'vite.config.js', 'vite.config.mjs', 'vite.config.cjs'];
const CSS_FILES = ['styles.css', 'style.css', 'src/styles.css', 'src/style.css', 'src/index.css'];

interface PackageJsonShape {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
}

function readPackageJson(cwd: string): PackageJsonShape | undefined {
  const pkgPath = join(cwd, 'package.json');
  if (!existsSync(pkgPath)) return undefined;
  try {
    return JSON.parse(readFileSync(pkgPath, 'utf8')) as PackageJsonShape;
  } catch {
    return undefined;
  }
}

/** Detect the BrishStack project type from config files and `package.json`. */
export function detectProjectType(cwd: string = process.cwd()): ProjectType {
  const pkg = readPackageJson(cwd);
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };

  if (PRESS_CONFIGS.some((file) => existsSync(join(cwd, file))) || '@brishstack/press' in deps) {
    return 'docs';
  }
  if (
    VITE_CONFIGS.some((file) => existsSync(join(cwd, file))) ||
    'vite' in deps ||
    '@brishstack/js' in deps ||
    '@brishstack/ui' in deps ||
    '@brishstack/router' in deps ||
    '@brishstack/primitives' in deps ||
    pkg?.scripts?.dev
  ) {
    return 'app';
  }
  if ('@brishstack/css' in deps || CSS_FILES.some((file) => existsSync(join(cwd, file)))) {
    return 'css';
  }
  return 'unknown';
}

/** Parse CLI flags for `dev`. */
export function parseDevArgs(argv: string[]): DevOptions {
  const { values } = parseArgs({
    args: argv,
    strict: false,
    allowPositionals: true,
    options: {
      port: { type: 'string', short: 'p' },
      host: { type: 'string' },
      open: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      json: { type: 'boolean', default: false },
    },
  });
  return {
    port: typeof values.port === 'string' ? values.port : undefined,
    host: typeof values.host === 'string' ? values.host : undefined,
    open: Boolean(values.open),
    help: Boolean(values.help),
    json: Boolean(values.json),
  };
}

/** Resolve the underlying dev-server command spec for the detected project type. */
export function resolveDevCommand(
  type: ProjectType,
  cwd: string = process.cwd(),
  options?: Partial<DevOptions>,
): CommandSpec | undefined {
  const pm = detectPM(cwd);
  const serverFlags: string[] = [];
  if (options?.port) serverFlags.push('--port', options.port);
  if (options?.host) serverFlags.push('--host', options.host);
  if (options?.open) serverFlags.push('--open');

  switch (type) {
    case 'docs':
      return runBinCommand(pm, 'bspress', ['dev', ...serverFlags]);
    case 'app':
      return runBinCommand(pm, 'vite', serverFlags);
    case 'css':
      return runBinCommand(pm, 'bscss', ['--watch']);
    default:
      return undefined;
  }
}

/** Parse a raw stdin keypress chunk into a dev-hub shortcut key, or `null` if unrecognized. */
export function parseShortcut(chunk: string | Buffer): DevShortcutKey | null {
  const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
  if (text === '\x03') return 'q';
  if (text.length !== 1) return null;
  const key = text.toLowerCase();
  if (DEV_SHORTCUTS.some((s) => s.key === key)) return key as DevShortcutKey;
  return null;
}

/** Render the compact Expo-style shortcut bar. */
export function formatShortcutBar(): string {
  return DEV_SHORTCUTS.map(({ key, label }) => `${pc.bold(pc.cyan(key))} ${pc.dim(label)}`).join(pc.dim(' · '));
}

/** Render help text for `brishstack dev`. */
export function formatDevHelp(): string {
  const lines = [
    header('dev'),
    '',
    'Start an interactive dev hub for Vite apps, Press docs, or CSS-only projects.',
    '',
    `${pc.bold('Usage:')}`,
    '  brishstack dev [options]',
    '',
    `${pc.bold('Options:')}`,
    '  -p, --port <port>   Port to pass to the dev server',
    '      --host <host>   Host to bind to',
    '      --open          Open the browser automatically',
    '      --json          Print detected project/command info as JSON and exit',
    '  -h, --help          Show this help message',
    '',
    `${pc.bold('Interactive shortcuts (TTY):')}`,
    ...DEV_SHORTCUTS.map(({ key, label }) => `  ${pc.cyan(key)}  ${label}`),
  ];
  return lines.join('\n');
}

function defaultUrlFor(type: ProjectType, options: DevOptions): string {
  const host = options.host && options.host !== '0.0.0.0' ? options.host : 'localhost';
  const port = options.port ?? (type === 'docs' ? '4173' : '5173');
  return `http://${host}:${port}`;
}

function openBrowser(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => {});
  child.unref();
}

function spawnServer(spec: CommandSpec, cwd: string): ChildProcess {
  return spawn(spec.cmd, spec.args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

function stopChild(child: ChildProcess | undefined): void {
  if (!child || child.exitCode !== null || child.killed) return;
  try {
    child.kill('SIGTERM');
  } catch {
    // Process may already have exited.
  }
}

async function runSiblingCommand(name: 'add' | 'doctor' | 'icons' | 'theme', cwd: string): Promise<void> {
  const modPath = `./${name}.js`;
  try {
    const mod = (await import(modPath)) as { run?: (argv: string[], cwd?: string) => Promise<number> };
    if (typeof mod.run === 'function') {
      await mod.run([], cwd);
    } else {
      console.log(pc.yellow(`Command "${name}" does not export run().`));
    }
  } catch (error) {
    console.log(pc.red(`Failed to run "${name}": ${error instanceof Error ? error.message : String(error)}`));
  }
}

export interface DevDispatchContext {
  cwd: string;
  type: ProjectType;
  options: DevOptions;
  restart: () => void;
  quit: () => void;
  open?: (url: string) => void;
  runCommand?: (name: 'add' | 'doctor' | 'icons' | 'theme', cwd: string) => Promise<void>;
  runCss?: (cwd: string) => Promise<void>;
  print?: (text: string) => void;
}

/** Dispatch a single interactive dev-hub shortcut. */
export async function dispatchShortcut(key: DevShortcutKey, ctx: DevDispatchContext): Promise<void> {
  const print = ctx.print ?? ((text: string) => console.log(text));
  switch (key) {
    case 'o': {
      const url = defaultUrlFor(ctx.type, ctx.options);
      print(pc.dim(`Opening ${url}...`));
      (ctx.open ?? openBrowser)(url);
      return;
    }
    case 'a':
      await (ctx.runCommand ?? runSiblingCommand)('add', ctx.cwd);
      return;
    case 't':
      await (ctx.runCommand ?? runSiblingCommand)('theme', ctx.cwd);
      return;
    case 'i':
      await (ctx.runCommand ?? runSiblingCommand)('icons', ctx.cwd);
      return;
    case 'd':
      await (ctx.runCommand ?? runSiblingCommand)('doctor', ctx.cwd);
      return;
    case 'c':
      if (ctx.runCss) await ctx.runCss(ctx.cwd);
      else await runTargetCli(KNOWN_CLIS.css, ['--help'], { cwd: ctx.cwd });
      return;
    case 'r':
      print(pc.dim('Restarting dev server...'));
      ctx.restart();
      return;
    case '?':
      print(formatDevHelp());
      return;
    case 'q':
      ctx.quit();
      return;
  }
}

/** Run the BrishStack interactive dev hub. */
export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const options = parseDevArgs(argv);
  if (options.help) {
    console.log(formatDevHelp());
    return 0;
  }

  const type = detectProjectType(cwd);
  const spec = resolveDevCommand(type, cwd, options);

  if (options.json) {
    printJson({
      type,
      cwd,
      command: spec ? formatCommand(spec) : null,
      spec: spec ?? null,
    });
    return spec ? 0 : 1;
  }

  if (!spec) {
    console.error(pc.red('Could not detect a BrishStack, Vite, Press, or CSS project in this directory.'));
    console.error(pc.dim('Create one with: brishstack create'));
    return 1;
  }

  const interactive = isInteractive({ json: options.json });
  if (!interactive) {
    console.log(`${header('dev')} ${pc.dim(`(${type}: ${formatCommand(spec)})`)}`);
    return await new Promise<number>((resolve) => {
      const child = spawnServer(spec, cwd);
      const onSignal = (signal: NodeJS.Signals) => {
        try {
          child.kill(signal);
        } catch {}
      };
      const onInt = () => onSignal('SIGINT');
      const onTerm = () => onSignal('SIGTERM');
      process.once('SIGINT', onInt);
      process.once('SIGTERM', onTerm);
      const cleanup = () => {
        process.off('SIGINT', onInt);
        process.off('SIGTERM', onTerm);
      };
      child.on('error', (error) => {
        cleanup();
        console.error(pc.red(`Failed to start dev server: ${error.message}`));
        resolve(1);
      });
      child.on('exit', (code) => {
        cleanup();
        resolve(code ?? 0);
      });
    });
  }

  console.log(`${header('dev')} ${pc.dim(`(${type}: ${formatCommand(spec)})`)}`);
  console.log(formatShortcutBar());

  const wasRaw = Boolean(process.stdin.isRaw);
  const setRaw = (raw: boolean) => {
    if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(raw);
    }
  };

  let child: ChildProcess | undefined;
  let restarting = false;
  let closing = false;
  let busy = false;
  let doneResolve: ((code: number) => void) | undefined;

  const restoreTerminal = () => {
    process.stdin.off('data', onData);
    process.off('SIGINT', onSigInt);
    process.off('SIGTERM', onSigTerm);
    setRaw(wasRaw);
    process.stdin.pause();
  };

  const finish = (code: number) => {
    if (closing) return;
    closing = true;
    restoreTerminal();
    stopChild(child);
    doneResolve?.(code);
  };

  const startChild = () => {
    child = spawnServer(spec, cwd);
    child.on('error', (error) => {
      console.error(pc.red(`Failed to start dev server: ${error.message}`));
      finish(1);
    });
    child.on('exit', (code) => {
      if (restarting) {
        restarting = false;
        if (!closing) startChild();
        return;
      }
      if (!closing) finish(code ?? 0);
    });
  };

  const restart = () => {
    restarting = true;
    stopChild(child);
    if (!child || child.exitCode !== null) {
      restarting = false;
      startChild();
    }
  };

  const onSigInt = () => finish(0);
  const onSigTerm = () => finish(0);

  const onData = (chunk: Buffer) => {
    if (busy || closing) return;
    const key = parseShortcut(chunk);
    if (!key) return;
    if (key === 'q') {
      finish(0);
      return;
    }
    busy = true;
    const needsPrompt = key === 'a' || key === 't' || key === 'i' || key === 'd' || key === 'c';
    if (needsPrompt) setRaw(false);
    void dispatchShortcut(key, {
      cwd,
      type,
      options,
      restart,
      quit: () => finish(0),
    })
      .catch((error) => {
        console.error(pc.red(error instanceof Error ? error.message : String(error)));
      })
      .finally(() => {
        busy = false;
        if (!closing) {
          if (needsPrompt) setRaw(true);
          console.log(formatShortcutBar());
        }
      });
  };

  try {
    setRaw(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
    process.once('SIGINT', onSigInt);
    process.once('SIGTERM', onSigTerm);
    return await new Promise<number>((resolve) => {
      doneResolve = resolve;
      startChild();
    });
  } catch (error) {
    restoreTerminal();
    stopChild(child);
    throw error;
  }
}
