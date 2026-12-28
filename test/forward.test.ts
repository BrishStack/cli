import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isForwardTarget } from '../src/commands/forward.js';
import { collectInfo } from '../src/commands/info.js';
import { KNOWN_CLIS, resolveCliEntry } from '../src/resolve.js';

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

  it('resolves sibling CLI entries when not installed locally', () => {
    const cwd = makeDir();
    const resolved = resolveCliEntry(KNOWN_CLIS.ui, cwd);
    expect(['sibling', 'none']).toContain(resolved.source);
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
