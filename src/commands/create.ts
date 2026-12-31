import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cancel, confirm, intro, isCancel, multiselect, outro, select, text } from '@clack/prompts';
import pc from 'picocolors';
import { header, isInteractive, printJson, readCommonFlags } from '../env.js';
import { detectPM, formatCommand, installCommand, type PackageManager, runCommand } from '../pm.js';
import { KNOWN_CLIS, runTargetCli } from '../resolve.js';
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
  --theme-color <color>   Colour of the ui extra: ${THEME_COLORS.map((c) => c.value).join(', ')}
  --theme-radius <px>     Corners of buttons and fields, in pixels (app)
  --theme-code <code>     Theme code from the Theme Builder, for the ui extra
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

  const fail = (message: string) => {
    if (common.json) printJson({ ok: false, error: message });
    else console.error(pc.red(message));
    return 1;
  };
  if (themeColor !== undefined && !THEME_COLORS.some((c) => c.value === themeColor))
    return fail(`Unknown colour "${themeColor}". Valid: ${THEME_COLORS.map((c) => c.value).join(', ')}`);
  if (themeColor && themeCode) return fail('Give --theme-color or --theme-code, not both.');

  if (interactive) {
    intro(header('Create a new project'));

    if (!dirArg) {
      const answer = await text({
        message: 'Project directory',
        placeholder: 'my-brishstack-app',
        defaultValue: 'my-brishstack-app',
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

    if (templateMeta?.supportsTheme && extras.includes('ui') && !themeColor && !themeCode) {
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
        validate: (v) => (v?.trim() && !Number.isFinite(Number(v)) ? 'Enter a valid number.' : undefined),
      });
      if (isCancel(radiusInput)) {
        cancel('Cancelled.');
        return 1;
      }
      if (radiusInput?.trim()) themeRadius = Number(radiusInput?.trim());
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
  const { supportsExtras, supportsTheme } = TEMPLATES.find((t) => t.name === template) ?? {};
  if (extras.length > 0 && !supportsExtras) return fail(`The ${template} template takes no extras.`);
  if (themeRadius !== undefined && !supportsTheme) return fail(`The ${template} template takes no --theme-radius.`);
  if ((themeColor || themeCode) && !(supportsTheme && extras.includes('ui')))
    return fail('A colour or theme code needs the app template with the ui extra: --extras ui');
  const code = themeCode ?? THEME_COLORS.find((c) => c.value === themeColor && c.value !== 'black')?.code;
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
    ...(themeRadius === undefined ? {} : { themeRadius }),
  });

  const pm: PackageManager = (pmOverride as PackageManager | undefined) ?? detectPM(cwd);
  if (pm === 'yarn') {
    // Without a node_modules folder, TypeScript 7 finds no types and no shared settings.
    files['.yarnrc.yml'] = 'nodeLinker: node-modules\n';
    files['.gitignore'] += '.yarn/install-state.gz\n';
  }

  mkdirSync(targetDir, { recursive: true });
  for (const [relPath, content] of Object.entries(files)) {
    const fullPath = join(targetDir, relPath);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, 'utf8');
  }

  let installed = false;
  let gitInitialized = false;

  if (doInstall) {
    const spec = installCommand(pm);
    installed = runCommand(spec, targetDir, common.json) === 0;
  }

  let themed = false;
  if (code && installed) themed = runTargetCli(KNOWN_CLIS.ui, ['init', '--preset', code], targetDir, common.json) === 0;

  if (doGit) {
    const res = spawnSync('git', ['init'], {
      cwd: targetDir,
      stdio: 'ignore',
    });
    gitInitialized = res.status === 0;
  }

  // The files are there either way, and the next steps name what is left.
  const isDone = (!doInstall || installed) && (!code || !installed || themed);
  const nextSteps = [`cd ${targetName}`];
  if (!installed) nextSteps.push(formatCommand(installCommand(pm)));
  if (code && !themed) nextSteps.push(`npx bsui init --preset ${code}`);
  const script = template === 'library' ? 'test' : 'dev';
  nextSteps.push(pm === 'npm' ? `npm run ${script}` : `${pm} run ${script}`);

  if (common.json) {
    printJson({
      ok: isDone,
      dir: targetDir,
      name: projectName,
      template,
      extras,
      pm,
      installed,
      themed,
      gitInitialized,
      files: Object.keys(files).sort(),
      nextSteps,
    });
    return isDone ? 0 : 1;
  }

  if (interactive) {
    outro(`Created ${pc.bold(projectName)} (${template}).\n  ${nextSteps.join('\n  ')}`);
  } else {
    console.log(header(`Created ${projectName} (${template})`));
    console.log(`Directory: ${targetDir}`);
    console.log(`Next steps:\n  ${nextSteps.join('\n  ')}`);
  }

  return isDone ? 0 : 1;
}
