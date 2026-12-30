import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { renderTemplate } from '../src/templates/index.js';

// The packages are not on npm yet: those of the docs repository beside this one, where it is there.
const modules = fileURLToPath(new URL('../../docs/node_modules', import.meta.url));
let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it.skipIf(!existsSync(modules)).each([
  ['app', []],
  ['app', ['router']],
  ['app', ['router', 'ui', 'icons']],
  ['minimal', []],
] as const)(
  'a new project from `%s` with %j builds, and its types are right',
  (template, extras) => {
    dir = mkdtempSync(join(tmpdir(), 'brishstack-build-test-'));
    for (const [file, text] of Object.entries(renderTemplate({ name: 'My Shop', template, extras: [...extras] }))) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    symlinkSync(modules, join(dir, 'node_modules'));
    for (const [tool = '', ...args] of [
      ['vite', 'build', '--logLevel', 'warn'],
      ['tsc', '--noEmit'],
    ]) {
      const { status, stdout, stderr } = spawnSync(join(modules, '.bin', tool), args, { cwd: dir, encoding: 'utf8' });
      expect([tool, status, stdout + stderr]).toEqual([tool, 0, '']);
    }
  },
  60_000,
);
