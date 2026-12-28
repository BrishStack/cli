import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cancel, confirm, intro, isCancel, multiselect, outro, select, spinner, text } from '@clack/prompts';
import pc from 'picocolors';
import { header, isInteractive, printJson, readCommonFlags } from '../env.js';
import { detectPM, formatCommand, installCommand, type PackageManager } from '../pm.js';
import {
  EXTRAS,
  type ExtraName,
  isExtraName,
  isTemplateName,
  renderTemplate,
  TEMPLATES,
  type TemplateName,
  THEME_COLORS,
} from '../templates/index.js';

const HELP = `${header('create')}

Usage:
  brishstack create [dir] [options]
  create-brishstack [dir] [options]

Options:
  -t, --template <name>   Template: app, minimal, docs, html, library
  -e, --extras <list>     Comma-separated extras: router,ui,primitives,icons,store
  --theme-color <color>   Optional theme color preset (e.g. jade, cobalt, black)
  --theme-radius <px>     Optional control radius in pixels
  --theme-code <code>     Optional encoded theme string for bsui apply
  --pm <manager>          Package manager: npm, pnpm, yarn, bun
  --no-install            Skip installing dependencies
  --no-git                Skip git init
  -y, --yes               Accept defaults without prompting
  --json                  Output machine-readable JSON
  -h, --help              Show this help
`;

function parseExtras(raw: string | undefined): ExtraName[] {
  if (!raw) return [];
  const items = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const invalid = items.filter((item) => !isExtraName(item));
  if (invalid.length > 0) {
    throw new Error(`Unknown extra(s): ${invalid.join(', ')}. Valid: ${EXTRAS.map((e) => e.name).join(', ')}`);
  }
  return [...new Set(items)] as ExtraName[];
}

function isPackageManager(value: string): value is PackageManager {
  return value === 'npm' || value === 'pnpm' || value === 'yarn' || value === 'bun';
}

function isDirEmpty(dir: string): boolean {
  if (!existsSync(dir)) return true;
  return readdirSync(dir).length === 0;
}

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const common = readCommonFlags(argv);
  if (common.help) {
    console.log(HELP);
    return 0;
  }

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: false,
      options: {
        template: { type: 'string', short: 't' },
        extras: { type: 'string', short: 'e' },
        'theme-color': { type: 'string' },
        'theme-radius': { type: 'string' },
        'theme-code': { type: 'string' },
        pm: { type: 'string' },
        'no-install': { type: 'boolean', default: false },
        'no-git': { type: 'boolean', default: false },
        yes: { type: 'boolean', short: 'y', default: false },
        json: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }

  const interactive = isInteractive(common) && !common.yes;
  let dirArg = parsed.positionals[0];
  let templateArg = parsed.values.template as string | undefined;
  let extras: ExtraName[] = [];
  let themeColor = parsed.values['theme-color'] as string | undefined;
  const rawRadius = parsed.values['theme-radius'] as string | undefined;
  let themeRadius: number | undefined = rawRadius !== undefined ? Number(rawRadius) : undefined;
  const themeCode = parsed.values['theme-code'] as string | undefined;
  let doInstall = !parsed.values['no-install'];
  let doGit = !parsed.values['no-git'];
  const pmOverride = parsed.values.pm as string | undefined;

  if (rawRadius !== undefined && !Number.isFinite(themeRadius)) {
    console.error(`Invalid --theme-radius: ${rawRadius}`);
    return 1;
  }
  if (pmOverride !== undefined && !isPackageManager(pmOverride)) {
    console.error(`Unknown package manager "${pmOverride}". Valid: npm, pnpm, yarn, bun`);
    return 1;
  }
  if (templateArg !== undefined && !isTemplateName(templateArg)) {
    console.error(`Unknown template "${templateArg}". Valid: ${TEMPLATES.map((t) => t.name).join(', ')}`);
    return 1;
  }

  try {
    extras = parseExtras(parsed.values.extras as string | undefined);
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }

  if (interactive) {
    intro(header('Create a new project'));

    if (!dirArg) {
      const answer = await text({
        message: 'Project directory',
        placeholder: 'my-brishstack-app',
        defaultValue: 'my-brishstack-app',
        validate: (v) => (!v.trim() ? 'Please enter a directory name.' : undefined),
      });
      if (isCancel(answer)) {
        cancel('Cancelled.');
        return 1;
      }
      dirArg = answer.trim();
    }

    if (!templateArg) {
      const picked = await select<TemplateName>({
        message: 'Choose a template',
        options: TEMPLATES.map((t) => ({ value: t.name, label: t.label, hint: t.hint })),
      });
      if (isCancel(picked)) {
        cancel('Cancelled.');
        return 1;
      }
      templateArg = picked;
    }

    const templateMeta = TEMPLATES.find((t) => t.name === templateArg);
    if (templateMeta?.supportsExtras && parsed.values.extras === undefined) {
      const picked = await multiselect<ExtraName>({
        message: 'Add optional packages',
        required: false,
        options: EXTRAS.map((e) => ({ value: e.name, label: e.label, hint: e.hint })),
      });
      if (isCancel(picked)) {
        cancel('Cancelled.');
        return 1;
      }
      extras = picked;
    }

    if (templateMeta?.supportsTheme && !themeColor && !themeCode) {
      const pickedColor = await select<string>({
        message: 'Theme color preset',
        options: THEME_COLORS.map((c) => ({ value: c.value, label: c.label })),
      });
      if (isCancel(pickedColor)) {
        cancel('Cancelled.');
        return 1;
      }
      themeColor = pickedColor === 'black' ? undefined : pickedColor;
    }

    if (templateMeta?.supportsTheme && themeRadius === undefined && !themeCode) {
      const radiusInput = await text({
        message: 'Control border radius (px, leave blank for default 10)',
        placeholder: '10',
        validate: (v) => (v.trim() && !Number.isFinite(Number(v)) ? 'Enter a valid number.' : undefined),
      });
      if (isCancel(radiusInput)) {
        cancel('Cancelled.');
        return 1;
      }
      if (radiusInput.trim()) themeRadius = Number(radiusInput.trim());
    }

    if (!parsed.values['no-install']) {
      const ans = await confirm({ message: 'Install dependencies now?', initialValue: true });
      if (isCancel(ans)) {
        cancel('Cancelled.');
        return 1;
      }
      doInstall = ans;
    }

    if (!parsed.values['no-git']) {
      const ans = await confirm({ message: 'Initialize a git repository?', initialValue: true });
      if (isCancel(ans)) {
        cancel('Cancelled.');
        return 1;
      }
      doGit = ans;
    }
  }

  const targetName = dirArg ?? 'my-brishstack-app';
  const template: TemplateName = (templateArg as TemplateName | undefined) ?? 'app';
  const targetDir = resolve(cwd, targetName);
  const projectName = basename(targetDir);

  if (!isDirEmpty(targetDir)) {
    const message = `Directory "${targetDir}" already exists and is not empty.`;
    if (common.json) {
      printJson({ ok: false, error: message, dir: targetDir });
    } else {
      console.error(pc.red(message));
    }
    return 1;
  }

  const files = renderTemplate({
    name: projectName,
    template,
    extras,
    themeColor,
    themeRadius,
    themeCode,
  });

  mkdirSync(targetDir, { recursive: true });
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(targetDir, relPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, 'utf8');
  }

  const pm: PackageManager = (pmOverride as PackageManager | undefined) ?? detectPM(cwd);
  let installed = false;
  let gitInitialized = false;

  if (doInstall) {
    const spec = installCommand(pm);
    const spin = interactive ? spinner() : undefined;
    spin?.start(`Installing dependencies with ${formatCommand(spec)}...`);
    const res = spawnSync(spec.cmd, spec.args, {
      cwd: targetDir,
      stdio: common.json ? 'ignore' : 'inherit',
    });
    installed = res.status === 0;
    spin?.stop(installed ? 'Dependencies installed.' : 'Install failed — run manually.');
  }

  if (doGit) {
    const res = spawnSync('git', ['init'], {
      cwd: targetDir,
      stdio: 'ignore',
    });
    gitInitialized = res.status === 0;
  }

  const nextSteps = [`cd ${targetName}`];
  if (!installed) nextSteps.push(formatCommand(installCommand(pm)));
  nextSteps.push(pm === 'npm' ? 'npm run dev' : `${pm} dev`);
  if (themeCode) nextSteps.push(`npx bsui apply ${themeCode}`);

  if (common.json) {
    printJson({
      ok: true,
      dir: targetDir,
      name: projectName,
      template,
      extras,
      pm,
      installed,
      gitInitialized,
      files: Object.keys(files).sort(),
      nextSteps,
    });
    return 0;
  }

  if (interactive) {
    outro(`Created ${pc.bold(projectName)} (${template}).\n  ${nextSteps.join('\n  ')}`);
  } else {
    console.log(header(`Created ${projectName} (${template})`));
    console.log(`Directory: ${targetDir}`);
    console.log(`Next steps:\n  ${nextSteps.join('\n  ')}`);
  }

  return 0;
}
