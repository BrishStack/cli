import { describe, expect, it } from 'vitest';
import { run, searchIcons, toComponentName } from '../src/commands/icons.js';

describe('icons', () => {
  it('converts kebab-case names to PascalCase Icon components', () => {
    expect(toComponentName('arrow-up-right')).toBe('ArrowUpRightIcon');
    expect(toComponentName('dollar')).toBe('DollarIcon');
    expect(toComponentName('brand-github')).toBe('BrandGithubIcon');
  });

  it('loads all 304 UI icons across 18 sets and 32 brand logos', () => {
    const all = searchIcons('');
    expect(all.totalIcons).toBe(304);
    expect(all.totalSets).toBe(18);
    expect(all.totalBrands).toBe(32);
    expect(all.count).toBe(336);
  });

  it('filters by query and style and handles reserved export names', () => {
    const dollar = searchIcons('dollar', 'fill');
    expect(dollar.results[0]?.name).toBe('dollar');
    expect(dollar.results[0]?.svgPath).toBe('@brishstack/icons/svg/fill/dollar.svg');
    expect(dollar.results[0]?.importLine).toBe("import { DollarIcon } from '@brishstack/icons/jsx';");

    const pkg = searchIcons('package', 'stroke').results.find((entry) => entry.name === 'package');
    expect(pkg?.exportName).toBe('packageIcon');
    expect(pkg?.importLine).toBe("import { packageIcon } from '@brishstack/icons/jsx';");
  });

  it('supports --json and rejects invalid --style', async () => {
    expect(await run(['dollar', '--json'])).toBe(0);
    expect(await run(['dollar', '--style', 'outline'])).toBe(1);
  });
});
