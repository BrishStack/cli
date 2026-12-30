import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { run, searchIcons, toComponentName } from '../src/commands/icons.js';

let cwd = '';
let installed = '';
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'bstack-icons-'));
  installed = join(cwd, 'node_modules/@brishstack/icons');
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, 'package.json'), '{}');
  writeFileSync(
    join(installed, 'icons.json'),
    JSON.stringify({ Commerce: ['dollar', 'package'], Files: ['package-open'], Brands: ['brand-github'] }),
  );
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('icons', () => {
  it('converts kebab-case names to PascalCase Icon components', () => {
    expect(toComponentName('arrow-up-right')).toBe('ArrowUpRightIcon');
    expect(toComponentName('brand-github')).toBe('BrandGithubIcon');
  });

  it('counts icons, sets and logos, and finds the closest name first', () => {
    expect(searchIcons('', 'stroke', cwd)).toMatchObject({ totalIcons: 3, totalSets: 2, totalBrands: 1, count: 4 });
    const { results } = searchIcons('package', 'fill', cwd);
    expect(results.map(({ name }) => name)).toEqual(['package', 'package-open']);
    expect(results[0]).toMatchObject({
      svgPath: '@brishstack/icons/svg/fill/package.svg',
      importLine: "import { PackageIcon } from '@brishstack/icons/jsx';",
    });
  });

  // Not there in a copy of this repository alone.
  const real = fileURLToPath(new URL('../../icons', import.meta.url));
  it.skipIf(!existsSync(join(real, 'dist')))('names every component as the package does', () => {
    cpSync(join(real, 'icons.json'), join(installed, 'icons.json'));
    const exported = readFileSync(join(real, 'dist/generated/components.js'), 'utf8');
    const { count, results } = searchIcons('', 'stroke', cwd);
    expect(count).toBeGreaterThan(300);
    expect(results.filter(({ component }) => !new RegExp(`\\b${component}\\b`).test(exported))).toEqual([]);
  });

  it('supports --json and rejects invalid --style', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await run(['dollar', '--json'], cwd)).toBe(0);
    expect(await run(['dollar', '--style', 'outline'], cwd)).toBe(1);
  });
});
