import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import pc from 'picocolors';
import { header, printJson } from '../env.js';
import { resolvePackageFile } from '../resolve.js';

export type IconStyle = 'stroke' | 'fill';

export interface IconEntry {
  name: string;
  set: string;
  component: string;
  exportName: string;
  importLine: string;
  svgPath: string;
  isBrand: boolean;
}

export interface IconSearchResult {
  query: string;
  style: IconStyle;
  totalIcons: number;
  totalBrands: number;
  totalSets: number;
  count: number;
  results: IconEntry[];
}

const RESERVED_EXPORTS: Record<string, string> = {
  package: 'packageIcon',
  function: 'functionIcon',
};

/** Convert kebab-case icon name to PascalCase component name ending in `Icon`. */
export function toComponentName(name: string): string {
  const pascal = name
    .split('-')
    .filter(Boolean)
    .map((part) => (part[0] ? part[0].toUpperCase() + part.slice(1) : ''))
    .join('');
  return `${pascal}Icon`;
}

/** Load and flatten `icons.json` into searchable entries. */
export function loadIconsCatalog(
  cwd: string = process.cwd(),
  style: IconStyle = 'stroke',
): {
  entries: IconEntry[];
  totalIcons: number;
  totalBrands: number;
  totalSets: number;
} {
  const filePath = resolvePackageFile('@brishstack/icons', 'icons', 'icons.json', cwd);
  if (!filePath) {
    throw new Error(
      'Could not find @brishstack/icons (icons.json). Install @brishstack/icons or run inside the monorepo.',
    );
  }
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, string[]>;
  const entries: IconEntry[] = [];
  let totalIcons = 0;
  let totalBrands = 0;
  let totalSets = 0;

  for (const [set, names] of Object.entries(raw)) {
    const isBrand = set === 'Brands';
    if (!isBrand) totalSets += 1;
    for (const name of names) {
      if (isBrand) totalBrands += 1;
      else totalIcons += 1;
      const component = toComponentName(name);
      const exportName = RESERVED_EXPORTS[name] ?? component;
      const importLine = `import { ${exportName} } from '@brishstack/icons/jsx';`;
      const svgPath = `@brishstack/icons/svg/${style}/${name}.svg`;
      entries.push({ name, set, component, exportName, importLine, svgPath, isBrand });
    }
  }

  return { entries, totalIcons, totalBrands, totalSets };
}

/** Search loaded icons by name or set (exact first, prefix next, substring last). */
export function searchIcons(query: string, style: IconStyle = 'stroke', cwd: string = process.cwd()): IconSearchResult {
  const { entries, totalIcons, totalBrands, totalSets } = loadIconsCatalog(cwd, style);
  const needle = query.trim().toLowerCase();

  let matched: IconEntry[];
  if (!needle) {
    matched = entries;
  } else {
    matched = entries
      .filter((entry) => entry.name.toLowerCase().includes(needle) || entry.set.toLowerCase().includes(needle))
      .sort((a, b) => {
        const aExact = a.name === needle ? 0 : a.name.startsWith(needle) ? 1 : 2;
        const bExact = b.name === needle ? 0 : b.name.startsWith(needle) ? 1 : 2;
        return aExact - bExact || a.name.localeCompare(b.name);
      });
  }

  return {
    query,
    style,
    totalIcons,
    totalBrands,
    totalSets,
    count: matched.length,
    results: matched,
  };
}

function copyToClipboard(text: string): boolean {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['pbcopy', []]
      : process.platform === 'win32'
        ? ['clip', []]
        : ['xclip', ['-selection', 'clipboard']];
  const result = spawnSync(cmd, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
  return result.status === 0;
}

const USAGE = `${header('icons')}

Usage: bstack icons [query] [--style stroke|fill] [--copy] [--json]

Searches all 304 UI icons (18 sets) and 32 brand logos from @brishstack/icons.

Options:
  --style <name>  SVG style path: stroke (default) or fill
  --copy          Copy the first result's import snippet to the clipboard
  --json          Output structured JSON`;

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      style: { type: 'string', default: 'stroke' },
      copy: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const styleRaw = String(values.style ?? 'stroke');
  if (styleRaw !== 'stroke' && styleRaw !== 'fill') {
    console.error(`Invalid --style "${styleRaw}". Use "stroke" or "fill".`);
    return 1;
  }
  const style: IconStyle = styleRaw;
  const query = positionals.join(' ');

  let result: IconSearchResult;
  try {
    result = searchIcons(query, style, cwd);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }

  if (values.json) {
    printJson(result);
    return 0;
  }

  console.log(header('icons'));
  console.log(pc.dim(`${result.totalIcons} icons across ${result.totalSets} sets + ${result.totalBrands} brand logos`));
  console.log('');

  if (result.count === 0) {
    console.log(`No icons matched "${query}".`);
    return 0;
  }

  const shown = result.results.slice(0, 25);
  for (const entry of shown) {
    console.log(`  ${pc.cyan(entry.name)} ${pc.dim(`(${entry.set})`)}`);
    console.log(`    ${entry.importLine}`);
    console.log(`    ${pc.dim(entry.svgPath)}`);
  }
  if (result.count > shown.length) {
    console.log('');
    console.log(pc.dim(`…and ${result.count - shown.length} more. Refine your query or pass --json.`));
  }

  if (values.copy && result.results[0]) {
    const snippet = result.results[0].importLine;
    if (copyToClipboard(snippet)) {
      console.log('');
      console.log(pc.green(`Copied to clipboard: ${snippet}`));
    } else {
      console.log('');
      console.log(pc.yellow('Could not copy to clipboard (no pbcopy/xclip/clip available).'));
    }
  }
  return 0;
}
