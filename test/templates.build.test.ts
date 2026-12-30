import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { renderTemplate } from '../src/templates/index.js';

// The packages are not on npm yet: those of the docs repository beside this one, where it is there.
// `npm run check:packed` does the same with a real install.
const docs = fileURLToPath(new URL('../../docs/node_modules', import.meta.url));
const own = fileURLToPath(new URL('../node_modules', import.meta.url));
let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Links every package of a `node_modules` that is not there yet. */
function link(from: string, to: string) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from).filter((each) => !each.startsWith('.'))) {
    if (name.startsWith('@')) link(join(from, name), join(to, name));
    else if (!existsSync(join(to, name))) symlinkSync(join(from, name), join(to, name));
  }
}

it.skipIf(!existsSync(docs)).each([
  ['app', [], ['build', 'typecheck']],
  ['app', ['router'], ['build', 'typecheck']],
  ['app', ['router', 'ui', 'primitives', 'icons', 'store'], ['build', 'typecheck']],
  ['minimal', [], ['build', 'typecheck']],
  ['docs', [], ['build', 'check']],
  ['html', [], ['build']],
  ['library', [], ['build', 'typecheck', 'test']],
] as const)(
  'a new project from `%s` with %j: %j pass',
  (template, extras, scripts) => {
    dir = mkdtempSync(join(tmpdir(), 'brishstack-build-test-'));
    const files = renderTemplate({ name: 'My Shop', template, extras: [...extras] });
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    link(docs, join(dir, 'node_modules'));
    link(own, join(dir, 'node_modules'));
    const PATH = [join(docs, '.bin'), join(own, '.bin'), process.env.PATH].join(delimiter);
    const commands: Record<string, string> = JSON.parse(files['package.json'] ?? '').scripts;
    for (const script of scripts) {
      const { status, stdout, stderr } = spawnSync(commands[script] ?? '', {
        cwd: dir,
        encoding: 'utf8',
        shell: true,
        env: { ...process.env, PATH },
      });
      const output = stdout + stderr;
      expect([script, status, status ? output : '']).toEqual([script, 0, '']);
      expect(output).not.toMatch(/warn|fail/i);
    }
  },
  60_000,
);
