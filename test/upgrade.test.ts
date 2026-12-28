import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildUpgradePlan, run } from '../src/commands/upgrade.js';

const temps: string[] = [];
function makeTemp(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'bstack-upgrade-'));
  temps.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('upgrade', () => {
  it('returns an empty plan when no package.json exists', () => {
    const dir = makeTemp();
    const plan = buildUpgradePlan(dir);
    expect(plan.packages).toEqual([]);
    expect(plan.commands).toEqual([]);
  });

  it('builds lockstep pnpm upgrade commands without mutating package.json', () => {
    const pkgText = JSON.stringify({
      dependencies: { '@brishstack/js': '^0.1.0', '@brishstack/signals': '^0.1.0', other: '1.0.0' },
      devDependencies: { '@brishstack/compiler': '^0.1.0', vite: '^8.0.0' },
    });
    const dir = makeTemp({ 'package.json': pkgText, 'pnpm-lock.yaml': '' });

    const plan = buildUpgradePlan(dir);
    expect(plan.pm).toBe('pnpm');
    expect(plan.packages.map((p) => p.name)).toEqual(['@brishstack/js', '@brishstack/signals', '@brishstack/compiler']);
    expect(plan.commands).toEqual([
      { cmd: 'pnpm', args: ['up', '@brishstack/js@latest', '@brishstack/signals@latest'] },
      { cmd: 'pnpm', args: ['up', '@brishstack/compiler@latest'] },
    ]);
    expect(readFileSync(join(dir, 'package.json'), 'utf8')).toBe(pkgText);
  });

  it('returns 0 in --check and --json modes without mutating', async () => {
    const dir = makeTemp({
      'package.json': JSON.stringify({ dependencies: { '@brishstack/css': '^0.1.0' } }),
      'bun.lock': '',
    });
    expect(await run(['--check'], dir)).toBe(0);
    expect(await run(['--json'], dir)).toBe(0);
  });
});
