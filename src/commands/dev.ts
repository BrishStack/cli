import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs, stripVTControlCharacters } from 'node:util';
import pc from 'picocolors';
import { header, isInteractive, printJson } from '../env.js';
import { type CommandSpec, detectPM, formatCommand, installCommand } from '../pm.js';
import {
  KNOWN_CLIS,
  type PackageTarget,
  readDeps,
  readPackageJson,
  resolveCliEntry,
  runTargetCli,
} from '../resolve.js';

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
  { key: 'c', label: 'CSS components' },
  { key: 'r', label: 'restart' },
  { key: '?', label: 'help' },
  { key: 'q', label: 'quit' },
];

export interface DevOptions {
  port: string | undefined;
  host: string | undefined;
  open: boolean;
  help: boolean;
  json: boolean;
}

const VITE: PackageTarget = { pkg: 'vite', bin: 'vite', dev: true };
const ENDINGS = ['ts', 'mts', 'js', 'mjs', 'cjs'];
const hasConfig = (cwd: string, name: string) => ENDINGS.some((end) => existsSync(join(cwd, `${name}.config.${end}`)));

/** What kind of project a folder has, from its settings files and `package.json`. */
export function detectProjectType(cwd: string = process.cwd()): ProjectType {
  const deps = readDeps(cwd);
  if (hasConfig(cwd, 'press') || '@brishstack/press' in deps) return 'docs';
  if (hasConfig(cwd, 'vite') || 'vite' in deps) return 'app';
  if ('@brishstack/css' in deps) return 'css';
  return 'unknown';
}

/** What `bscss` is given: as the project's own `dev` script has it, else the first stylesheet that imports `css`. */
function cssArgs(cwd: string): string[] | undefined {
  const own = /^bscss\s+(.+)$/.exec(readPackageJson(cwd)?.scripts?.dev?.trim() ?? '')?.[1];
  if (own) return own.split(/\s+/);
  const file = ['app', 'index', 'styles', 'style']
    .flatMap((name) => [`src/${name}.css`, `${name}.css`])
    .find((path) => existsSync(join(cwd, path)) && readFileSync(join(cwd, path), 'utf8').includes('@brishstack/css'));
  return file ? ['build', file, '-o', `dist/${basename(file)}`, '--watch'] : undefined;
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

/** The tool that shows a project of this kind, and what it is given. */
export function resolveDevTool(
  type: ProjectType,
  cwd: string = process.cwd(),
  { port, host, open }: Partial<DevOptions> = {},
): { target: PackageTarget; args: string[] } | undefined {
  const server = [...(port ? ['--port', port] : []), ...(host ? ['--host', host] : [])];
  if (type === 'docs') return { target: KNOWN_CLIS.press, args: ['dev', ...server] };
  if (type === 'app') return { target: VITE, args: [...server, ...(open ? ['--open'] : [])] };
  const args = type === 'css' ? cssArgs(cwd) : undefined;
  return args && { target: KNOWN_CLIS.css, args };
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
    '      --open          Open the browser (apps with Vite)',
    '      --json          Print detected project/command info as JSON and exit',
    '  -h, --help          Show this help message',
    '',
    `${pc.bold('Interactive shortcuts (TTY):')}`,
    ...DEV_SHORTCUTS.map(({ key, label }) => `  ${pc.cyan(key)}  ${label}`),
  ];
  return lines.join('\n');
}

function openBrowser(url: string): void {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => {});
  child.unref();
}

/** Not through `npx`: a stop would then end `npx`, and leave the server running. */
function spawnServer(spec: CommandSpec, cwd: string, isHub = false): ChildProcess {
  return spawn(spec.cmd, spec.args, {
    cwd,
    // In the hub the keys are ours: Vite listens for some of the same ones.
    stdio: isHub ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    env: isHub ? { FORCE_COLOR: '1', ...process.env } : process.env,
  });
}

/** The first address in what a server says. */
export const findUrl = (text: string): string | undefined =>
  /https?:\/\/[^\s]+/.exec(stripVTControlCharacters(text))?.[0];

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
  /** Where the server said it is. */
  url?: string | undefined;
  restart: () => void;
  quit: () => void;
  open?: (url: string) => void;
  runCommand?: (name: 'add' | 'doctor' | 'icons' | 'theme', cwd: string) => Promise<void>;
  runCss?: (cwd: string) => void;
  print?: (text: string) => void;
}

/** Dispatch a single interactive dev-hub shortcut. */
export async function dispatchShortcut(key: DevShortcutKey, ctx: DevDispatchContext): Promise<void> {
  const print = ctx.print ?? ((text: string) => console.log(text));
  switch (key) {
    case 'o':
      if (!ctx.url) {
        print(pc.dim('There is no address to open.'));
        return;
      }
      print(pc.dim(`Opening ${ctx.url}...`));
      (ctx.open ?? openBrowser)(ctx.url);
      return;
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
      (ctx.runCss ?? ((cwd) => runTargetCli(KNOWN_CLIS.css, ['list', '--components'], cwd)))(ctx.cwd);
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
  const tool = resolveDevTool(type, cwd, options);
  const command = tool ? [tool.target.bin, ...tool.args].join(' ') : null;

  if (options.json) {
    printJson({ type, cwd, command });
    return tool ? 0 : 1;
  }

  if (!tool) {
    console.error(pc.red('There is no app with Vite, press site or stylesheet of @brishstack/css in this folder.'));
    console.error(pc.dim('Create one with: brishstack create'));
    return 1;
  }
  const { entryPath } = resolveCliEntry(tool.target, cwd);
  if (!entryPath) {
    const { pkg, dev } = tool.target;
    const install = formatCommand(installCommand(detectPM(cwd), pkg in readDeps(cwd) ? [] : [pkg], dev));
    console.error(pc.red(`${pkg} is not installed here. Run: ${install}`));
    return 1;
  }
  const spec: CommandSpec = { cmd: process.execPath, args: [entryPath, ...tool.args] };

  const interactive = isInteractive({ json: options.json });
  if (!interactive) {
    console.log(`${header('dev')} ${pc.dim(`(${type}: ${command})`)}`);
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

  console.log(`${header('dev')} ${pc.dim(`(${type}: ${command})`)}`);
  console.log(formatShortcutBar());

  const wasRaw = Boolean(process.stdin.isRaw);
  const setRaw = (raw: boolean) => {
    if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
      process.stdin.setRawMode(raw);
    }
  };

  let child: ChildProcess | undefined;
  let url: string | undefined;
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
    child = spawnServer(spec, cwd, true);
    child.stdout?.on('data', (part: Buffer) => {
      process.stdout.write(part);
      url ??= findUrl(part.toString());
    });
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
    url = undefined;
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
      url,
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
          // A prompt that ends pauses the input, and with it our keys.
          process.stdin.resume();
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
