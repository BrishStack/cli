import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectPM,
  formatCommand,
  installCommand,
  type PackageManager,
  runCommand,
  upgradeCommands,
} from '../src/pm.js';

const dirs: string[] = [];
const makeDir = (files: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'bstack-pm-'));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('pm', () => {
  it.skipIf(process.platform === 'win32')('says so when a command cannot be started', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(runCommand({ cmd: 'no-such-manager', args: [] }, makeDir())).toBe(1);
    expect(error.mock.calls.join()).toContain('Could not start no-such-manager');
    error.mockRestore();
  });

  it('detects package managers from lockfiles', () => {
    expect(detectPM(makeDir({ 'pnpm-lock.yaml': '' }))).toBe('pnpm');
    expect(detectPM(makeDir({ 'yarn.lock': '' }))).toBe('yarn');
    expect(detectPM(makeDir({ 'bun.lock': '' }))).toBe('bun');
    expect(detectPM(makeDir({ 'package-lock.json': '{}' }))).toBe('npm');
  });

  it('detects packageManager field in package.json', () => {
    expect(detectPM(makeDir({ 'package.json': JSON.stringify({ packageManager: 'pnpm@10.0.0' }) }))).toBe('pnpm');
    expect(detectPM(makeDir({ 'package.json': JSON.stringify({ packageManager: 'bun@1.2.0' }) }))).toBe('bun');
  });

  it('builds install and upgrade commands', () => {
    expect(formatCommand(installCommand('npm', ['@brishstack/ui']))).toBe('npm install @brishstack/ui');
    expect(formatCommand(installCommand('pnpm', ['@brishstack/ui'], true))).toBe('pnpm add -D @brishstack/ui');
    expect(formatCommand(installCommand('bun', ['@brishstack/ui'], true))).toBe('bun add -d @brishstack/ui');
    expect(formatCommand(installCommand('yarn'))).toBe('yarn install');

    // `web` asks for the exact version of `compiler`: they go together.
    const upgrade = (pm: PackageManager) =>
      upgradeCommands(pm, ['@brishstack/web'], ['@brishstack/compiler']).map(formatCommand);
    expect(upgrade('npm')).toEqual(['npm install @brishstack/web@latest @brishstack/compiler@latest']);
    expect(upgrade('pnpm')).toEqual(['pnpm update @brishstack/web@latest @brishstack/compiler@latest']);
    expect(upgrade('bun')).toEqual(['bun add @brishstack/web@latest', 'bun add -d @brishstack/compiler@latest']);
  });
});
