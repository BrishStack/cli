import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectProjectType,
  dispatchShortcut,
  findUrl,
  formatDevHelp,
  formatShortcutBar,
  parseDevArgs,
  parseShortcut,
  resolveDevTool,
  run,
} from '../src/commands/dev.js';

const temps: string[] = [];
function makeTemp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'brishstack-cli-dev-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('dev project detection', () => {
  it('detects docs projects from press.config.* or @brishstack/press', () => {
    const byConfig = makeTemp();
    writeFileSync(join(byConfig, 'press.config.ts'), 'export default {};');
    expect(detectProjectType(byConfig)).toBe('docs');

    const byDep = makeTemp();
    writeFileSync(join(byDep, 'package.json'), JSON.stringify({ devDependencies: { '@brishstack/press': '^0.1.0' } }));
    expect(detectProjectType(byDep)).toBe('docs');
  });

  it('detects app projects from vite.config.* or dependencies', () => {
    const byConfig = makeTemp();
    writeFileSync(join(byConfig, 'vite.config.ts'), 'export default {};');
    expect(detectProjectType(byConfig)).toBe('app');

    const byDep = makeTemp();
    writeFileSync(join(byDep, 'package.json'), JSON.stringify({ devDependencies: { vite: '^8.0.0' } }));
    expect(detectProjectType(byDep)).toBe('app');
  });

  it('detects css-only projects and unknown folders', () => {
    const cssDir = makeTemp();
    writeFileSync(join(cssDir, 'package.json'), JSON.stringify({ devDependencies: { '@brishstack/css': '^0.1.0' } }));
    expect(detectProjectType(cssDir)).toBe('css');

    const empty = makeTemp();
    expect(detectProjectType(empty)).toBe('unknown');
  });
});

describe('dev args and command resolution', () => {
  it('parses port, host, open, help, and json flags', () => {
    expect(parseDevArgs(['-p', '3000', '--host', '0.0.0.0', '--open', '--json'])).toEqual({
      port: '3000',
      host: '0.0.0.0',
      open: true,
      help: false,
      json: true,
    });
    expect(parseDevArgs(['--help']).help).toBe(true);
  });

  it('gives each kind of project its own tool', () => {
    const dir = makeTemp();
    expect(resolveDevTool('docs', dir, { port: '4000' })).toMatchObject({
      target: { bin: 'bspress' },
      args: ['dev', '--port', '4000'],
    });
    expect(resolveDevTool('app', dir, { open: true })).toMatchObject({ target: { bin: 'vite' }, args: ['--open'] });
    expect(resolveDevTool('unknown', dir)).toBeUndefined();
  });

  it('builds a stylesheet as the dev script has it, or the first one that imports css', () => {
    const dir = makeTemp();
    expect(resolveDevTool('css', dir)).toBeUndefined();
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src/app.css'), '@import "@brishstack/css";');
    expect(resolveDevTool('css', dir)?.args).toEqual(['build', 'src/app.css', '-o', 'dist/app.css', '--watch']);
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ scripts: { dev: 'bscss build a.css -o b.css --watch' } }),
    );
    expect(resolveDevTool('css', dir)?.args).toEqual(['build', 'a.css', '-o', 'b.css', '--watch']);
  });

  it('reads the address that the server prints, also in colour', () => {
    expect(findUrl('  \x1b[32m➜\x1b[0m Local: \x1b[36mhttp://localhost:\x1b[1m2748\x1b[22m/\x1b[39m\n')).toBe(
      'http://localhost:2748/',
    );
    expect(findUrl('ready')).toBeUndefined();
  });
});

describe('dev shortcuts and dispatch', () => {
  it('parses all supported shortcut keys and Ctrl+C', () => {
    for (const key of ['o', 'a', 't', 'i', 'd', 'c', 'r', '?', 'q']) {
      expect(parseShortcut(key)).toBe(key);
      expect(parseShortcut(key.toUpperCase())).toBe(key);
    }
    expect(parseShortcut('\x03')).toBe('q');
    expect(parseShortcut('x')).toBeNull();
    expect(parseShortcut('\x1b[A')).toBeNull();
  });

  it('dispatches shortcuts cleanly', async () => {
    const calls: string[] = [];
    const ctx = {
      cwd: '/tmp/app',
      url: 'http://localhost:2747/',
      restart: () => calls.push('restart'),
      quit: () => calls.push('quit'),
      open: (url: string) => calls.push(`open:${url}`),
      runCommand: async (name: string) => {
        calls.push(`cmd:${name}`);
      },
      runCss: () => {
        calls.push('css');
      },
      print: (text: string) => calls.push(`print:${text.length > 0}`),
    };

    await dispatchShortcut('o', ctx);
    await dispatchShortcut('a', ctx);
    await dispatchShortcut('t', ctx);
    await dispatchShortcut('i', ctx);
    await dispatchShortcut('d', ctx);
    await dispatchShortcut('c', ctx);
    await dispatchShortcut('r', ctx);
    await dispatchShortcut('?', ctx);
    await dispatchShortcut('q', ctx);

    expect(calls).toEqual([
      'print:true',
      'open:http://localhost:2747/',
      'cmd:add',
      'cmd:theme',
      'cmd:icons',
      'cmd:doctor',
      'css',
      'print:true',
      'restart',
      'print:true',
      'quit',
    ]);
  });

  it('renders shortcut bar and help text', () => {
    const bar = formatShortcutBar();
    for (const label of ['open', 'add', 'theme', 'icons', 'doctor', 'CSS', 'restart', 'help', 'quit']) {
      expect(bar).toContain(label);
    }
    expect(formatDevHelp()).toContain('brishstack dev');
  });
});

describe('dev run() help, json, and unknown folder handling', () => {
  it('prints help and exits 0', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const code = await run(['--help']);
    expect(code).toBe(0);
    expect(spy).toHaveBeenCalledOnce();
    expect(String(spy.mock.calls[0]?.[0])).toContain('--port');
  });

  it('prints JSON detection result for detected and unknown projects', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const appDir = makeTemp();
    writeFileSync(join(appDir, 'vite.config.ts'), 'export default {};');
    expect(await run(['--json', '--port', '4321'], appDir)).toBe(0);
    const parsed = JSON.parse(String(spy.mock.calls[0]?.[0])) as { type: string; command: string };
    expect(parsed.type).toBe('app');
    expect(parsed.command).toContain('--port 4321');

    spy.mockClear();
    const empty = makeTemp();
    expect(await run(['--json'], empty)).toBe(1);
    expect(JSON.parse(String(spy.mock.calls[0]?.[0])).type).toBe('unknown');
  });

  it('exits 1 cleanly for unknown project without TTY', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const empty = makeTemp();
    expect(await run([], empty)).toBe(1);
    expect(errSpy).toHaveBeenCalled();
  });
});
