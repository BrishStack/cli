import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isForwardTarget } from '../src/commands/forward.js';
import { collectInfo } from '../src/commands/info.js';
import { KNOWN_CLIS, resolveCliEntry, runTargetCli } from '../src/resolve.js';

const dirs: string[] = [];
const makeDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'bstack-fwd-'));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('forward and resolve', () => {
  it('recognizes valid forward targets only', () => {
    expect(isForwardTarget('ui')).toBe(true);
    expect(isForwardTarget('css')).toBe(true);
    expect(isForwardTarget('press')).toBe(true);
    expect(isForwardTarget('compile')).toBe(true);
    expect(isForwardTarget('unknown')).toBe(false);
    expect(isForwardTarget('doctor')).toBe(false);
  });

  it('runs the command that the project has, and gives its exit code', () => {
    const cwd = makeDir();
    const ui = join(cwd, 'node_modules/@brishstack/ui');
    mkdirSync(ui, { recursive: true });
    writeFileSync(join(ui, 'package.json'), JSON.stringify({ version: '0.1.0', bin: { bsui: 'cli.cjs' } }));
    writeFileSync(join(ui, 'cli.cjs'), 'process.exit(process.argv.length)');
    const nested = join(cwd, 'src');
    mkdirSync(nested);
    expect(resolveCliEntry(KNOWN_CLIS.ui, nested)).toEqual({ entryPath: join(ui, 'cli.cjs'), source: 'project' });
    expect(runTargetCli(KNOWN_CLIS.ui, ['a', 'b'], nested)).toBe(4);
  });

  it('says how to install a missing one, and never fetches it by its name', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runTargetCli(KNOWN_CLIS.css, ['build'], makeDir())).toBe(1);
    expect(error.mock.calls.join()).toContain('install @brishstack/css');
    error.mockRestore();
  });

  it('collects structured environment info', () => {
    const cwd = makeDir();
    const info = collectInfo(cwd);
    expect(info.node).toMatch(/^v\d+/);
    expect(info.cwd).toBe(cwd);
    expect(info.clis.ui?.bin).toBe('bsui');
    expect(info.clis.css?.bin).toBe('bscss');
    expect(info.clis.press?.bin).toBe('bspress');
    expect(info.clis.compile?.bin).toBe('bsc');
  });
});
