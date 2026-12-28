import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyWiringChanges, classifyTargets, planConfigWiring, run } from '../src/commands/add.js';

const tempDirs: string[] = [];
function makeTmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'brishstack-add-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
  vi.restoreAllMocks();
});

describe('classifyTargets', () => {
  it('separates runtime packages, dev packages, and UI components', () => {
    const result = classifyTargets(['router', '@brishstack/icons', 'press', 'ui/dialog', 'date-picker', 'compiler']);
    expect(result.packages).toEqual(['@brishstack/router', '@brishstack/icons']);
    expect(result.devPackages).toEqual(['@brishstack/press', '@brishstack/compiler']);
    expect(result.uiComponents).toEqual(['dialog', 'date-picker']);
  });
});

describe('config auto-wiring', () => {
  it('plans tsconfig, vite config, and CSS import changes safely', () => {
    const root = makeTmp();
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }, null, 2));
    writeFileSync(
      join(root, 'vite.config.ts'),
      `import { defineConfig } from 'vite';\n\nexport default defineConfig({\n  plugins: [],\n});\n`,
    );
    writeFileSync(join(root, 'src/app.css'), 'body { margin: 0; }\n');

    const changes = planConfigWiring(root, ['@brishstack/css', '@brishstack/ui']);
    expect(changes.map((c) => c.file).sort()).toEqual(['src/app.css', 'tsconfig.json', 'vite.config.ts']);

    applyWiringChanges(root, changes);
    expect(JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8')).compilerOptions).toMatchObject({
      jsx: 'preserve',
      jsxImportSource: '@brishstack/js',
    });
    const vite = readFileSync(join(root, 'vite.config.ts'), 'utf8');
    expect(vite).toContain("import { css } from '@brishstack/css/vite';");
    expect(vite).toContain('plugins: [css()]');
    const css = readFileSync(join(root, 'src/app.css'), 'utf8');
    expect(css).toContain('@import "@brishstack/css";');
    expect(css).toContain('@import "@brishstack/ui/theme.css";');

    // Re-running plan is idempotent.
    expect(planConfigWiring(root, ['@brishstack/css', '@brishstack/ui'])).toEqual([]);
  });
});

describe('add command', () => {
  it('supports --dry-run --json without modifying disk', async () => {
    const root = makeTmp();
    writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true } }));
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((msg: string) => out.push(msg));

    const code = await run(['ui', 'button', '--dry-run', '--json'], root);
    expect(code).toBe(0);
    const payload = JSON.parse(out.join('')) as {
      ok: boolean;
      dryRun: boolean;
      packages: string[];
      uiComponents: string[];
      wiring: { file: string }[];
    };
    expect(payload.ok).toBe(true);
    expect(payload.dryRun).toBe(true);
    expect(payload.packages).toEqual(['@brishstack/ui']);
    expect(payload.uiComponents).toEqual(['button']);
    expect(payload.wiring.map((w) => w.file)).toEqual(['tsconfig.json']);
    // Disk untouched.
    expect(readFileSync(join(root, 'tsconfig.json'), 'utf8')).not.toContain('jsxImportSource');
  });

  it('applies config wiring with --no-install --yes', async () => {
    const root = makeTmp();
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'src/app.css'), '/* existing */\n');
    const code = await run(['css', '--no-install', '--yes'], root);
    expect(code).toBe(0);
    expect(readFileSync(join(root, 'src/app.css'), 'utf8')).toContain('@import "@brishstack/css";');
  });
});
