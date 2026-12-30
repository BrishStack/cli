import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from '../src/commands/create.js';
import { renderTemplate, TEMPLATES } from '../src/templates/index.js';

const tempDirs: string[] = [];
function makeTmp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'brishstack-create-test-'));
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

describe('templates', () => {
  it('generates files for every template', () => {
    for (const meta of TEMPLATES) {
      const files = renderTemplate({ name: 'Demo App', template: meta.name });
      expect(Object.keys(files).length).toBeGreaterThan(2);
      expect(files['package.json']).toBeDefined();
      const pkg = JSON.parse(files['package.json'] ?? '{}') as { name: string };
      expect(pkg.name).toBe('demo-app');
    }
  });

  it('includes extras and theme options in app template', () => {
    const files = renderTemplate({
      name: 'My Shop',
      template: 'app',
      extras: ['router', 'ui', 'icons'],
      themeColor: 'jade',
      themeRadius: 12,
    });
    const pkg = JSON.parse(files['package.json'] ?? '{}') as { dependencies: Record<string, string> };
    expect(pkg.dependencies['@brishstack/router']).toBeDefined();
    expect(pkg.dependencies['@brishstack/ui']).toBeDefined();
    expect(pkg.dependencies['@brishstack/icons']).toBeDefined();
    expect(files['src/app.css']).toContain('@import "@brishstack/ui/theme.css";');
    expect(files['src/app.css']).toContain('--radius-control: 0.75rem;');
    expect(files['src/app.css']).toContain('jade');
    expect(files['src/main.tsx']).toContain("import { Button } from '@brishstack/ui/button';");
    expect(files['src/main.tsx']).toContain("import { Link, Outlet, Route, Router } from '@brishstack/router';");
  });
});

describe('create command', () => {
  it('scaffolds a minimal project with --no-install --no-git --yes --json', async () => {
    const root = makeTmp();
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((msg: string) => out.push(msg));

    const code = await run(['my-mini', '--template', 'minimal', '--no-install', '--no-git', '--yes', '--json'], root);
    expect(code).toBe(0);

    const payload = JSON.parse(out.join('')) as {
      ok: boolean;
      name: string;
      template: string;
      installed: boolean;
      gitInitialized: boolean;
      files: string[];
    };
    expect(payload.ok).toBe(true);
    expect(payload.name).toBe('my-mini');
    expect(payload.template).toBe('minimal');
    expect(payload.installed).toBe(false);
    expect(payload.gitInitialized).toBe(false);

    const projectDir = join(root, 'my-mini');
    expect(existsSync(join(projectDir, 'package.json'))).toBe(true);
    expect(existsSync(join(projectDir, 'tsconfig.json'))).toBe(true);
    expect(existsSync(join(projectDir, 'src/main.tsx'))).toBe(true);
    expect(readFileSync(join(projectDir, 'tsconfig.json'), 'utf8')).toContain('"@brishstack/js"');
  });

  it('scaffolds a docs template with softNav enabled', async () => {
    const root = makeTmp();
    const code = await run(['my-docs', '--template', 'docs', '--no-install', '--no-git', '--yes'], root);
    expect(code).toBe(0);
    const config = readFileSync(join(root, 'my-docs/press.config.ts'), 'utf8');
    expect(config).toContain('softNav: true');
    expect(existsSync(join(root, 'my-docs/docs/index.md'))).toBe(true);
  });

  it('refuses to overwrite a non-empty directory', async () => {
    const root = makeTmp();
    const existing = join(root, 'taken');
    writeFileSync(join(root, 'dummy.txt'), 'hi');
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((msg: string) => out.push(msg));
    const code = await run(['.', '--template', 'html', '--no-install', '--no-git', '--yes', '--json'], root);
    expect(code).toBe(1);
    expect(JSON.parse(out.join('')).ok).toBe(false);
    expect(existsSync(existing)).toBe(false);
  });

  it('rejects unknown templates', async () => {
    const root = makeTmp();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const code = await run(['bad', '--template', 'unknown', '--no-install', '--no-git'], root);
    expect(code).toBe(1);
    expect(errSpy).toHaveBeenCalled();
  });
});
