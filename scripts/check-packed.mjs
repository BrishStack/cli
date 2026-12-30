#!/usr/bin/env node
// Installs the two packed packages into an empty project, starts a project from every template with them, installs
// what it asks for, and runs its scripts: what a user gets.
//
// The other packages of BrishStack come from the repositories beside this one where they are there and built, else from npm.
//
//   npm run build && npm run check:packed
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'brishstack-cli-packed-'));
const failures = [];
const execute = promisify(execFile);
const npmrc = ['--no-audit', '--no-fund', '--prefer-offline'];

function report(label, passed, detail = '') {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}`);
  if (!passed) failures.push(`${label}\n${detail}`);
}

/** Runs a command. Gives what it wrote, and whether it went well. */
async function run(cmd, args, cwd) {
  try {
    const { stdout, stderr } = await execute(cmd, args, { cwd, maxBuffer: 2 ** 26 });
    return { ok: true, output: stdout + stderr, stdout };
  } catch (error) {
    return { ok: false, output: `${error.stdout ?? ''}${error.stderr ?? error}`, stdout: error.stdout ?? '' };
  }
}

async function pack(folder) {
  const { stdout } = await execute('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', temp], {
    cwd: folder,
    maxBuffer: 2 ** 26,
  });
  // A list, or by name since npm 12.
  const [{ name, filename }] = Object.values(JSON.parse(stdout));
  return [name, `file:${join(temp, filename)}`];
}

const TEMPLATES = [
  { folder: 'app', args: [], scripts: ['build', 'typecheck'] },
  {
    folder: 'full',
    args: ['--extras', 'router,ui,primitives,icons,store', '--theme-color', 'jade', '--theme-radius', '6'],
    scripts: ['build', 'typecheck'],
  },
  { folder: 'minimal', args: ['--template', 'minimal'], scripts: ['build', 'typecheck'] },
  { folder: 'docs', args: ['--template', 'docs'], scripts: ['build', 'check'] },
  { folder: 'html', args: ['--template', 'html'], scripts: ['build'] },
  { folder: 'library', args: ['--template', 'library'], scripts: ['build', 'typecheck', 'test'] },
];

try {
  const siblings = ['js/packages/signals', 'js/packages/core', 'js/packages/web', 'js/packages/compiler']
    .concat('js/packages/store', 'css', 'icons', 'primitives', 'router', 'ui', 'press')
    .map((folder) => join(root, '..', folder))
    .filter((folder) => existsSync(join(folder, 'dist')));
  const [[, cli], [, starter], ...packed] = await Promise.all(
    [root, join(root, 'create-brishstack'), ...siblings].map(pack),
  );
  const ours = Object.fromEntries(packed);
  console.log(`From the repositories beside this one: ${Object.keys(ours).join(', ') || 'nothing'}`);

  const tools = join(temp, 'tools');
  mkdirSync(tools);
  const tool = { private: true, dependencies: { '@brishstack/cli': cli, 'create-brishstack': starter } };
  writeFileSync(join(tools, 'package.json'), JSON.stringify({ ...tool, overrides: { '@brishstack/cli': cli } }));
  execFileSync('npm', ['install', ...npmrc], { cwd: tools, stdio: 'pipe' });
  const bin = (name) => join(tools, 'node_modules/.bin', name);
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const name of ['brishstack', 'bstack']) {
    const { ok, output } = await run(bin(name), ['--version'], temp);
    report(`${name} --version`, ok && output.trim() === version, output);
  }
  for (const name of ['@brishstack/cli', 'create-brishstack'])
    report(`${name} has its licence`, existsSync(join(tools, 'node_modules', name, 'LICENSE')));

  const check = async ({ folder, args, scripts }) => {
    const app = join(temp, folder);
    const made = await run(bin('create-brishstack'), [folder, ...args, '--no-install', '--yes', '--json'], temp);
    report(`${folder}: is created`, made.ok, made.output);
    if (!made.ok) return;
    const file = join(app, 'package.json');
    const own = JSON.parse(readFileSync(file, 'utf8'));
    for (const kind of ['dependencies', 'devDependencies'])
      for (const name of Object.keys(own[kind] ?? {})) if (ours[name]) own[kind][name] = ours[name];
    writeFileSync(file, JSON.stringify({ ...own, overrides: ours }));
    const installed = await run('npm', ['install', ...npmrc], app);
    report(`${folder}: installs`, installed.ok && !/npm (warn|error)/i.test(installed.output), installed.output);
    if (!installed.ok) return;

    const theme = JSON.parse(made.stdout).nextSteps.find((step) => step.startsWith('npx bsui '));
    if (theme) {
      const { ok, output } = await run('npx', ['--no', ...theme.split(' ').slice(1)], app);
      report(`${folder}: takes the colour`, ok && existsSync(join(app, 'src/ui-theme.css')), output);
    }
    for (const script of scripts) {
      const { ok, output } = await run('npm', ['run', script], app);
      report(`${folder}: npm run ${script}`, ok && !/\bwarn/i.test(output), output);
    }
    const doctor = await run(bin('brishstack'), ['doctor', '--json'], app);
    const { warn, error } = JSON.parse(doctor.stdout).summary;
    report(`${folder}: doctor finds nothing wrong`, doctor.ok && warn + error === 0, doctor.output);
    if (folder === 'full') {
      const icons = await run(bin('brishstack'), ['icons', 'trash', '--json'], app);
      report(`${folder}: finds an icon`, icons.ok && icons.stdout.includes('TrashIcon'), icons.output);
    }
  };
  // Three at a time, which a small machine still holds.
  const queue = [...TEMPLATES];
  await Promise.all(
    [1, 2, 3].map(async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await check(next);
    }),
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${failures.join('\n\n')}`);
  process.exit(1);
}
