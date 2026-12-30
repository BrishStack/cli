import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { run, runDoctor } from '../src/commands/doctor.js';

const temps: string[] = [];
function makeTemp(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'bstack-doctor-'));
  temps.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('doctor', () => {
  it('warns cleanly when no package.json exists', () => {
    const dir = makeTemp();
    const result = runDoctor(dir);
    expect(result.ok).toBe(true);
    expect(result.checks.some((c) => c.id === 'package-json' && c.level === 'warn')).toBe(true);
  });

  it('detects mismatched lockstep js versions and wrong tsconfig jsxImportSource', () => {
    const dir = makeTemp({
      'package.json': JSON.stringify({
        dependencies: {
          '@brishstack/js': '0.1.0',
          '@brishstack/signals': '0.2.0',
          '@brishstack/css': '0.1.0',
          '@brishstack/ui': '0.1.0',
        },
        devDependencies: { '@brishstack/compiler': '0.1.0', vite: '8.0.0' },
      }),
      'tsconfig.json': JSON.stringify({
        compilerOptions: { jsx: 'react', jsxImportSource: 'react' },
      }),
      'vite.config.ts': 'export default { plugins: [] };',
      'app.css': 'body { color: red; }',
    });

    const result = runDoctor(dir);
    expect(result.ok).toBe(false);
    expect(result.checks.find((c) => c.id === 'version-alignment')?.level).toBe('error');
    expect(result.checks.find((c) => c.id === 'tsconfig')?.level).toBe('error');
    expect(result.checks.find((c) => c.id === 'vite-plugins')?.level).toBe('warn');
    expect(result.checks.find((c) => c.id === 'css-import')?.level).toBe('warn');
    expect(result.checks.find((c) => c.id === 'ui-theme')?.level).toBe('warn');
  });

  it('fixes tsconfig.json jsxImportSource safely with --fix', () => {
    const dir = makeTemp({
      'package.json': JSON.stringify({
        dependencies: { '@brishstack/js': '0.1.0', '@brishstack/signals': '0.1.0' },
        devDependencies: { '@brishstack/compiler': '0.1.0' },
      }),
      'tsconfig.json': JSON.stringify({
        compilerOptions: { target: 'ES2022', jsxImportSource: 'preact' },
      }),
    });

    const result = runDoctor(dir, { fix: true });
    expect(result.ok).toBe(true);
    expect(result.fixed).toHaveLength(1);
    const updated = JSON.parse(readFileSync(join(dir, 'tsconfig.json'), 'utf8')) as {
      compilerOptions: { jsx: string; jsxImportSource: string; target: string };
    };
    expect(updated.compilerOptions.jsxImportSource).toBe('@brishstack/js');
    expect(updated.compilerOptions.jsx).toBe('preserve');
    expect(updated.compilerOptions.target).toBe('ES2022');
  });

  it('passes all checks for a healthy project and supports --json', async () => {
    const dir = makeTemp({
      'package.json': JSON.stringify({
        dependencies: {
          '@brishstack/js': '0.1.0',
          '@brishstack/signals': '0.1.0',
          '@brishstack/css': '0.1.0',
          '@brishstack/ui': '0.1.0',
        },
        devDependencies: {
          '@brishstack/compiler': '0.1.0',
          vite: '8.0.0',
        },
      }),
      'tsconfig.json': JSON.stringify({
        compilerOptions: { jsx: 'preserve', jsxImportSource: '@brishstack/js' },
      }),
      'vite.config.ts':
        "import brishstack from '@brishstack/compiler/vite';\nimport { brishstackCss } from '@brishstack/css/vite';\nexport default { plugins: [brishstackCss(), brishstack()] };",
      'app.css': '@import "@brishstack/css";\n/* bsui theme default: start */\n/* bsui theme: end */',
    });

    const result = runDoctor(dir);
    expect(result.ok).toBe(true);
    expect(result.summary.warn).toBe(0);
    expect(result.summary.error).toBe(0);

    const code = await run(['--json'], dir);
    expect(code).toBe(0);
  });

  it('asks press for Vite 8, and leaves a tsconfig on our preset alone', () => {
    const dir = makeTemp({
      'package.json': JSON.stringify({
        devDependencies: { '@brishstack/press': '^0.1.0', '@brishstack/compiler': '^0.1.0', vite: '^7.0.0' },
      }),
      'tsconfig.json': JSON.stringify({ extends: '@brishstack/tsconfig' }),
    });
    const { checks, fixed } = runDoctor(dir, { fix: true });
    expect(checks.filter(({ level }) => level !== 'ok').map(({ id }) => id)).toContain('vite');
    expect(checks.find(({ id }) => id === 'tsconfig')?.level).toBe('ok');
    expect(fixed).toEqual([]);
  });

  it('says that ui does not go inside another framework', () => {
    const dir = makeTemp({
      'package.json': JSON.stringify({ dependencies: { '@brishstack/ui': '^0.1.0', react: '^19.0.0' } }),
    });
    expect(runDoctor(dir).checks.find(({ id }) => id === 'framework')?.fix).toContain('@brishstack/primitives');
  });
});
