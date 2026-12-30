export type TemplateName = 'app' | 'minimal' | 'docs' | 'html' | 'library';
export type ExtraName = 'router' | 'ui' | 'primitives' | 'icons' | 'store';

export interface TemplateMeta {
  name: TemplateName;
  label: string;
  hint: string;
  supportsExtras: boolean;
  supportsTheme: boolean;
}

export interface ExtraMeta {
  name: ExtraName;
  label: string;
  hint: string;
  packages: string[];
}

export const TEMPLATES: readonly TemplateMeta[] = [
  {
    name: 'app',
    label: 'App (Vite + @brishstack/js + CSS)',
    hint: 'Full web app with optional router, UI, icons, and theme',
    supportsExtras: true,
    supportsTheme: true,
  },
  {
    name: 'minimal',
    label: 'Minimal (Vite + @brishstack/js)',
    hint: 'Smallest reactive starter with zero extra packages',
    supportsExtras: true,
    supportsTheme: false,
  },
  {
    name: 'docs',
    label: 'Docs (@brishstack/press)',
    hint: 'Static Markdown documentation site with soft navigation',
    supportsExtras: false,
    supportsTheme: false,
  },
  {
    name: 'html',
    label: 'HTML (Plain HTML + @brishstack/css)',
    hint: 'No bundler — utility CSS straight into HTML',
    supportsExtras: false,
    supportsTheme: false,
  },
  {
    name: 'library',
    label: 'Library (TypeScript package)',
    hint: 'Publishable ESM TypeScript package with Vitest',
    supportsExtras: false,
    supportsTheme: false,
  },
];

export const EXTRAS: readonly ExtraMeta[] = [
  {
    name: 'router',
    label: 'Router',
    hint: '@brishstack/router for typed client navigation',
    packages: ['@brishstack/router'],
  },
  {
    name: 'ui',
    label: 'UI Components',
    hint: '@brishstack/ui (84 themed accessible components)',
    packages: ['@brishstack/ui', '@brishstack/primitives', '@brishstack/icons', '@brishstack/css'],
  },
  {
    name: 'primitives',
    label: 'Primitives',
    hint: '@brishstack/primitives (unstyled accessible behavior)',
    packages: ['@brishstack/primitives'],
  },
  {
    name: 'icons',
    label: 'Icons',
    hint: '@brishstack/icons (304 icons + 32 brand logos)',
    packages: ['@brishstack/icons'],
  },
  {
    name: 'store',
    label: 'Signals / Store',
    hint: '@brishstack/signals for fine-grained state',
    packages: ['@brishstack/signals'],
  },
];

export const THEME_COLORS = [
  { value: 'black', label: 'Black (default)' },
  { value: 'jade', label: 'Jade' },
  { value: 'cobalt', label: 'Cobalt' },
  { value: 'iris', label: 'Iris' },
  { value: 'chili', label: 'Chili' },
  { value: 'mango', label: 'Mango' },
  { value: 'plum', label: 'Plum' },
  { value: 'river', label: 'River' },
  { value: 'lagoon', label: 'Lagoon' },
  { value: 'moss', label: 'Moss' },
] as const;

export interface TemplateRenderOptions {
  name: string;
  template: TemplateName;
  extras?: ExtraName[];
  themeColor?: string;
  themeRadius?: number;
  themeCode?: string;
}

const TEMPLATE_SET = new Set<string>(TEMPLATES.map((t) => t.name));
const EXTRA_SET = new Set<string>(EXTRAS.map((e) => e.name));

export function isTemplateName(value: string): value is TemplateName {
  return TEMPLATE_SET.has(value);
}

export function isExtraName(value: string): value is ExtraName {
  return EXTRA_SET.has(value);
}

function toPackageName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'brishstack-app';
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}

function collectExtraPackages(extras: ExtraName[]): string[] {
  const pkgs: string[] = [];
  for (const extra of extras) {
    const meta = EXTRAS.find((e) => e.name === extra);
    if (meta) pkgs.push(...meta.packages);
  }
  return uniqueSorted(pkgs);
}

const GITIGNORE = `node_modules
dist
.DS_Store
*.log
`;

function renderApp({
  name,
  extras = [],
  themeColor,
  themeRadius,
  themeCode,
}: TemplateRenderOptions): Record<string, string> {
  const pkgName = toPackageName(name);
  const hasUi = extras.includes('ui');
  const hasRouter = extras.includes('router');
  const hasIcons = extras.includes('icons') || hasUi;
  const extraPkgs = collectExtraPackages(extras);

  const deps: Record<string, string> = {
    '@brishstack/js': 'latest',
    '@brishstack/web': 'latest',
    '@brishstack/signals': 'latest',
    '@brishstack/css': 'latest',
  };
  for (const pkg of extraPkgs) {
    deps[pkg] = 'latest';
  }

  const devDeps: Record<string, string> = {
    '@brishstack/compiler': 'latest',
    typescript: '^5.9.0',
    vite: '^7.0.0',
  };

  const pkgJson = {
    name: pkgName,
    private: true,
    version: '0.0.0',
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'vite build',
      preview: 'vite preview',
      typecheck: 'tsc --noEmit',
    },
    dependencies: Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b))),
    devDependencies: devDeps,
  };

  const cssLines = ['@import "@brishstack/css";'];
  if (hasUi) cssLines.push('@import "@brishstack/ui/theme.css";');
  if (themeRadius !== undefined && Number.isFinite(themeRadius)) {
    cssLines.push('', '@theme {', `  --radius-control: ${themeRadius / 16}rem;`, '}');
  }
  if (themeColor && themeColor !== 'black') {
    cssLines.push('', `/* Theme color preference: ${themeColor} (apply with: npx bsui apply <code>) */`);
  }
  if (themeCode) {
    cssLines.push('', `/* Theme code: ${themeCode} (apply with: npx bsui apply ${themeCode}) */`);
  }

  const mainImports = ["import { signal } from '@brishstack/js';", "import { render } from '@brishstack/web';"];
  if (hasUi) mainImports.push("import { Button } from '@brishstack/ui/button';");
  if (hasIcons) mainImports.push("import { SparklesIcon } from '@brishstack/icons/jsx';");
  if (hasRouter) mainImports.push("import { Link, Outlet, Route, Router } from '@brishstack/router';");
  mainImports.push("import './app.css';");

  const iconEl = hasIcons ? '<SparklesIcon /> ' : '';
  const buttonEl = hasUi
    ? '<Button variant="primary" onClick={() => setCount((n) => n + 1)}>Count is {count()}</Button>'
    : '<button class="btn btn-primary" onClick={() => setCount((n) => n + 1)}>Count is {count()}</button>';

  const home = `<main class="mx-auto max-w-xl p-8 space-y-4">
      <h1 class="text-3xl font-semibold tracking-tight">${iconEl}${name}</h1>
      <p class="opacity-80">Edit <code>src/main.tsx</code> and save to reload.</p>
      ${buttonEl}
    </main>`;
  const page = (component: string) => `function ${component}() {
  const [count, setCount] = signal(0);

  return (
    ${home}
  );
}
`;

  const app = hasRouter
    ? `${page('Home')}
const About = () => (
  <main class="mx-auto max-w-xl p-8 space-y-4">
    <h1 class="text-3xl font-semibold tracking-tight">About</h1>
    <p>Add a page: write a component, and a Route for it below.</p>
  </main>
);

const Layout = () => (
  <>
    <nav class="mx-auto flex max-w-xl gap-4 px-8 pt-8 underline" aria-label="Main">
      <Link to="/">Home</Link>
      <Link to="/about">About</Link>
    </nav>
    <Outlet />
  </>
);

const App = () => (
  <Router notFound={{ view: () => <h1>There is no such page</h1>, title: 'Not found' }}>
    <Route path="/" view={Layout}>
      <Route path="/" view={Home} title=${JSON.stringify(name)} />
      <Route path="/about" view={About} title="About" />
    </Route>
  </Router>
);
`
    : page('App');

  const mainTsx = `${mainImports.join('\n')}

${app}
const root = document.getElementById('app');
if (root) render(() => <App />, root);
`;

  return {
    '.gitignore': GITIGNORE,
    'package.json': `${JSON.stringify(pkgJson, null, 2)}\n`,
    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'preserve',
          jsxImportSource: '@brishstack/js',
          types: ['vite/client'],
          strict: true,
          noEmit: true,
          skipLibCheck: true,
        },
        include: ['src'],
      },
      null,
      2,
    )}\n`,
    'vite.config.ts': `import brishstack from '@brishstack/compiler/vite';
import { brishstackCss as css } from '@brishstack/css/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [brishstack(), css()],
});
`,
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${name}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    'src/app.css': `${cssLines.join('\n')}\n`,
    'src/main.tsx': mainTsx,
    'README.md': `# ${name}

Created with \`create-brishstack\` (\`app\` template).

## Scripts

- \`npm run dev\` — start Vite dev server
- \`npm run build\` — build for production
- \`npm run typecheck\` — check TypeScript types
`,
  };
}

function renderMinimal({ name, extras = [] }: TemplateRenderOptions): Record<string, string> {
  const pkgName = toPackageName(name);
  const deps: Record<string, string> = {
    '@brishstack/js': 'latest',
    '@brishstack/web': 'latest',
  };
  for (const pkg of collectExtraPackages(extras)) {
    deps[pkg] = 'latest';
  }

  return {
    '.gitignore': GITIGNORE,
    'package.json': `${JSON.stringify(
      {
        name: pkgName,
        private: true,
        version: '0.0.0',
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          typecheck: 'tsc --noEmit',
        },
        dependencies: Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b))),
        devDependencies: {
          '@brishstack/compiler': 'latest',
          typescript: '^5.9.0',
          vite: '^7.0.0',
        },
      },
      null,
      2,
    )}\n`,
    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'ESNext',
          moduleResolution: 'bundler',
          jsx: 'preserve',
          jsxImportSource: '@brishstack/js',
          types: ['vite/client'],
          strict: true,
          noEmit: true,
          skipLibCheck: true,
        },
        include: ['src'],
      },
      null,
      2,
    )}\n`,
    'vite.config.ts': `import brishstack from '@brishstack/compiler/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [brishstack()],
});
`,
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${name}</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    'src/main.tsx': `import { signal } from '@brishstack/js';
import { render } from '@brishstack/web';

function App() {
  const [count, setCount] = signal(0);
  return <button onClick={() => setCount((n) => n + 1)}>Count: {count()}</button>;
}

const root = document.getElementById('app');
if (root) render(() => <App />, root);
`,
    'README.md': `# ${name}

Created with \`create-brishstack\` (\`minimal\` template).

- \`npm run dev\` — start Vite dev server
- \`npm run build\` — build for production
`,
  };
}

function renderDocs({ name }: TemplateRenderOptions): Record<string, string> {
  const pkgName = toPackageName(name);
  return {
    '.gitignore': GITIGNORE,
    'package.json': `${JSON.stringify(
      {
        name: pkgName,
        private: true,
        version: '0.0.0',
        type: 'module',
        scripts: {
          dev: 'bspress dev',
          build: 'bspress build',
          check: 'bspress check',
        },
        devDependencies: {
          '@brishstack/press': 'latest',
        },
      },
      null,
      2,
    )}\n`,
    'press.config.ts': `import { defineConfig } from '@brishstack/press';

export default defineConfig({
  title: ${JSON.stringify(name)},
  softNav: true,
  nav: [{ text: 'Docs', to: '/getting-started' }],
  side: {
    '/': [
      {
        text: 'Guide',
        pages: ['index', 'getting-started'],
      },
    ],
  },
});
`,
    'docs/index.md': `---
home: true
---

# ${name}

Documentation built with \`@brishstack/press\`.

[Get started](/getting-started)
`,
    'docs/getting-started.md': `# Getting started

Edit Markdown files in \`docs/\` and run \`npm run dev\`.
`,
    'README.md': `# ${name}

Documentation site created with \`create-brishstack\` (\`docs\` template).

- \`npm run dev\` — start Press dev server
- \`npm run build\` — build static HTML site into \`dist/\`
`,
  };
}

function renderHtml({ name }: TemplateRenderOptions): Record<string, string> {
  const pkgName = toPackageName(name);
  return {
    '.gitignore': GITIGNORE,
    'package.json': `${JSON.stringify(
      {
        name: pkgName,
        private: true,
        version: '0.0.0',
        type: 'module',
        scripts: {
          dev: 'bscss src/app.css -o dist/app.css --watch',
          build: 'bscss src/app.css -o dist/app.css',
        },
        devDependencies: {
          '@brishstack/css': 'latest',
        },
      },
      null,
      2,
    )}\n`,
    'src/app.css': '@import "@brishstack/css";\n',
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${name}</title>
    <link rel="stylesheet" href="./dist/app.css" />
  </head>
  <body class="p-8">
    <main class="mx-auto max-w-xl space-y-4">
      <h1 class="text-3xl font-semibold">${name}</h1>
      <p>Plain HTML styled with <code>@brishstack/css</code>.</p>
    </main>
  </body>
</html>
`,
    'README.md': `# ${name}

Plain HTML starter created with \`create-brishstack\` (\`html\` template).

- \`npm run dev\` — watch CSS with \`bscss\`
- \`npm run build\` — compile \`dist/app.css\`
`,
  };
}

function renderLibrary({ name }: TemplateRenderOptions): Record<string, string> {
  const pkgName = toPackageName(name);
  return {
    '.gitignore': GITIGNORE,
    'package.json': `${JSON.stringify(
      {
        name: pkgName,
        version: '0.0.0',
        type: 'module',
        exports: {
          '.': {
            types: './dist/index.d.ts',
            default: './dist/index.js',
          },
        },
        files: ['dist'],
        scripts: {
          build: 'tsc -p tsconfig.json',
          typecheck: 'tsc --noEmit',
          test: 'vitest run',
        },
        devDependencies: {
          typescript: '^5.9.0',
          vitest: '^3.2.0',
        },
      },
      null,
      2,
    )}\n`,
    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          outDir: './dist',
          rootDir: './src',
          declaration: true,
          strict: true,
          noUncheckedIndexedAccess: true,
          skipLibCheck: true,
        },
        include: ['src'],
      },
      null,
      2,
    )}\n`,
    'src/index.ts': `export function greet(target = 'BrishStack'): string {
  return \`Hello, \${target}!\`;
}
`,
    'test/index.test.ts': `import { describe, expect, it } from 'vitest';
import { greet } from '../src/index.js';

describe('greet', () => {
  it('greets the target', () => {
    expect(greet('world')).toBe('Hello, world!');
  });
});
`,
    'README.md': `# ${name}

TypeScript library created with \`create-brishstack\` (\`library\` template).

- \`npm run build\` — compile declarations and ESM output to \`dist/\`
- \`npm test\` — run Vitest suite
`,
  };
}

/** Generate all files for the requested template. */
export function renderTemplate(options: TemplateRenderOptions): Record<string, string> {
  switch (options.template) {
    case 'app':
      return renderApp(options);
    case 'minimal':
      return renderMinimal(options);
    case 'docs':
      return renderDocs(options);
    case 'html':
      return renderHtml(options);
    case 'library':
      return renderLibrary(options);
  }
}
