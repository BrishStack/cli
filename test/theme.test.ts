import { describe, expect, it } from 'vitest';
import { run, THEME_BUILDER_URL } from '../src/commands/theme.js';

describe('theme', () => {
  it('prints theme builder URL in studio --json mode', async () => {
    const code = await run(['studio', '--json']);
    expect(code).toBe(0);
    expect(THEME_BUILDER_URL).toBe('https://ui.brishstack.com/builder/');
  });

  it('prints actions and studio URL when invoked with --json and no subcommand', async () => {
    expect(await run(['--json'])).toBe(0);
  });

  it('supports --help and rejects unknown subcommands', async () => {
    expect(await run(['--help'])).toBe(0);
    expect(await run(['nonexistent'])).toBe(1);
  });
});
