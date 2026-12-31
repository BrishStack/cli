import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { run } from '../src/commands/create.js';
import { renderTemplate, TEMPLATES, THEME_COLORS } from '../src/templates/index.js';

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
      themeRadius: 12,
    });
    const pkg = JSON.parse(files['package.json'] ?? '{}') as { dependencies: Record<string, string> };
    expect(pkg.dependencies['@brishstack/router']).toBeDefined();
    expect(pkg.dependencies['@brishstack/ui']).toBeDefined();
    expect(pkg.dependencies['@brishstack/icons']).toBeDefined();
    expect(files['src/app.css']).toContain('@import "@brishstack/ui/theme.css";');
    expect(files['src/app.css']).toContain('--radius-control: 0.75rem;');
    expect(files['src/main.tsx']).toContain("import { Button } from '@brishstack/ui/button';");
    expect(files['src/main.tsx']).toContain("import { Link, Outlet, Route, Router } from '@brishstack/router';");
  });
});

// Not there in a copy of this repository alone.
const theme = new URL('../../ui/dist/theme/index.js', import.meta.url);
it.skipIf(!existsSync(theme))('has every colour of ui, with the code that ui gives it', async () => {
  const { encodeTheme, mainNames } = await import(theme.href);
  expect(THEME_COLORS.map(({ value, code }) => [value, code])).toEqual(
    ['black', ...mainNames].map((color) => [color, encodeTheme({ color })]),
  );
});

it('keeps the marks of HTML and JSX in a folder name out of the pages', () => {
  const files = renderTemplate({ name: '{a}<b>', template: 'app' });
  expect(files['index.html']).toContain('<title>ab</title>');
  expect(files['src/main.tsx']).not.toContain('<b>');
});

describe('create command', () => {
  it.each([
    [['--template', 'docs', '--extras', 'router'], 'takes no extras'],
    [['--template', 'app', '--theme-color', 'jade'], '--extras ui'],
    [['--extras', 'ui', '--theme-color', 'pink'], 'Unknown colour'],
    [['--extras', 'ui', '--theme-color', 'jade', '--theme-code', 'x'], 'not both'],
  ])('refuses %j, which it could not do', async (args, message) => {
    const root = makeTmp();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await run(['shop', ...args, '--no-install', '--no-git', '--yes'], root)).toBe(1);
    expect(error.mock.calls.join()).toContain(message);
    expect(existsSync(join(root, 'shop'))).toBe(false);
  });

  it('names the theme in the next steps when nothing is installed', async () => {
    const root = makeTmp();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const args = ['shop', '--extras', 'ui', '--theme-color', 'jade', '--no-install', '--no-git', '--yes', '--json'];
    expect(await run(args, root)).toBe(0);
    expect(JSON.parse(String(log.mock.calls[0]?.[0])).nextSteps).toEqual([
      'cd shop',
      'npm install',
      'npx bsui init --preset Wtl6h3w3ZESGYE3q',
      'npm run dev',
    ]);
  });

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
    expect(readFileSync(join(projectDir, 'tsconfig.json'), 'utf8')).toContain('"@brishstack/tsconfig"');
  });

  it('gives Yarn a node_modules folder, where TypeScript finds the packages', async () => {
    const root = makeTmp();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const flags = ['--template', 'minimal', '--no-install', '--no-git', '--yes', '--json'];

    expect(await run(['with-yarn', ...flags, '--pm', 'yarn'], root)).toBe(0);
    expect(readFileSync(join(root, 'with-yarn/.yarnrc.yml'), 'utf8')).toBe('nodeLinker: node-modules\n');
    expect(readFileSync(join(root, 'with-yarn/.gitignore'), 'utf8')).toContain('.yarn/install-state.gz\n');

    expect(await run(['with-npm', ...flags, '--pm', 'npm'], root)).toBe(0);
    expect(existsSync(join(root, 'with-npm/.yarnrc.yml'))).toBe(false);
  });

  it('names vite in the library, which vitest asks for and Yarn does not add', () => {
    const pkg = JSON.parse(renderTemplate({ name: 'lib', template: 'library' })['package.json'] ?? '{}');
    expect(pkg.devDependencies).toHaveProperty('vite');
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
