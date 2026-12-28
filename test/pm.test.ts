import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectPM, formatCommand, installCommand, runBinCommand, upgradeCommand } from '../src/pm.js';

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

  it('builds install, run, and upgrade commands', () => {
    expect(formatCommand(installCommand('npm', ['@brishstack/ui']))).toBe('npm install @brishstack/ui');
    expect(formatCommand(installCommand('pnpm', ['@brishstack/ui'], true))).toBe('pnpm add -D @brishstack/ui');
    expect(formatCommand(installCommand('bun', ['@brishstack/ui'], true))).toBe('bun add -d @brishstack/ui');
    expect(formatCommand(installCommand('yarn'))).toBe('yarn install');

    expect(formatCommand(runBinCommand('npm', 'bsui', ['init']))).toBe('npx bsui init');
    expect(formatCommand(runBinCommand('pnpm', 'bspress', ['dev']))).toBe('pnpm exec bspress dev');
    expect(formatCommand(runBinCommand('yarn', 'bscss', ['--watch']))).toBe('yarn bscss --watch');
    expect(formatCommand(runBinCommand('bun', 'bsc', ['src']))).toBe('bunx bsc src');

    expect(formatCommand(upgradeCommand('npm', ['@brishstack/js', '@brishstack/ui@1.2.3']))).toBe(
      'npm install @brishstack/js@latest @brishstack/ui@1.2.3',
    );
    expect(formatCommand(upgradeCommand('pnpm', ['@brishstack/js']))).toBe('pnpm up @brishstack/js@latest');
    expect(formatCommand(upgradeCommand('bun', ['@brishstack/js']))).toBe('bun update @brishstack/js@latest');
  });
});
