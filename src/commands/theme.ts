import { spawnSync } from 'node:child_process';
import { isCancel, select, text } from '@clack/prompts';
import pc from 'picocolors';
import { header, isInteractive, printJson } from '../env.js';
import { KNOWN_CLIS, runTargetCli } from '../resolve.js';

export const THEME_BUILDER_URL = 'https://ui.brishstack.com/builder/';
export const THEME_ACTIONS = ['init', 'apply', 'import', 'studio'] as const;
export type ThemeAction = (typeof THEME_ACTIONS)[number];

function openUrl(url: string): boolean {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  const result = spawnSync(cmd, args, { stdio: 'ignore' });
  return result.status === 0;
}

const USAGE = `${header('theme')}

Usage: bstack theme [init|apply|import|studio] [--json]

Manage your @brishstack/ui theme or open the visual Theme Builder.

Subcommands:
  init [--preset <code>] [--css <file>]   Add a theme to this project
  apply <code> [--css <file>]             Apply a theme code
  import <file> [--css <file>]            Import a shadcn theme stylesheet
  studio                                  Open ${THEME_BUILDER_URL}

Options:
  --json  Output structured JSON`;

export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const isHelp = argv.includes('--help') || argv.includes('-h');
  const isJson = argv.includes('--json');

  if (isHelp) {
    console.log(USAGE);
    return 0;
  }

  let action = argv.find((arg) => !arg.startsWith('-'));
  const rest = action ? argv.slice(argv.indexOf(action) + 1).filter((arg) => arg !== '--json') : [];

  if (!action) {
    if (isJson) {
      printJson({ actions: THEME_ACTIONS, studioUrl: THEME_BUILDER_URL });
      return 0;
    }
    if (!isInteractive({ json: isJson })) {
      console.log(USAGE);
      return 0;
    }
    const chosen = await select({
      message: 'Choose a theme action',
      options: [
        { value: 'init', label: 'init', hint: 'Add @brishstack/ui theme to this project' },
        { value: 'apply', label: 'apply', hint: 'Apply a theme code' },
        { value: 'import', label: 'import', hint: 'Import a shadcn stylesheet theme' },
        { value: 'studio', label: 'studio', hint: `Open ${THEME_BUILDER_URL}` },
      ],
    });
    if (isCancel(chosen)) return 0;
    action = chosen;
    if (chosen === 'apply' || chosen === 'import') {
      const given = await text({
        message: chosen === 'apply' ? 'Theme code, from the Theme Builder' : 'The stylesheet with the shadcn theme',
        validate: (value) => (value?.trim() ? undefined : 'Please enter one.'),
      });
      if (isCancel(given)) return 0;
      rest.push(given.trim());
    }
  }

  if (action === 'studio') {
    const opened = !isJson && isInteractive({ json: isJson }) ? openUrl(THEME_BUILDER_URL) : false;
    if (isJson) {
      printJson({ action: 'studio', url: THEME_BUILDER_URL, opened });
      return 0;
    }
    console.log(header('theme studio'));
    console.log(`Visual Theme Builder: ${pc.cyan(THEME_BUILDER_URL)}`);
    if (opened) console.log(pc.dim('Opened in your browser.'));
    return 0;
  }

  if (action === 'init' || action === 'apply' || action === 'import') {
    return runTargetCli(KNOWN_CLIS.ui, [action, ...rest], cwd);
  }

  console.error(`Unknown theme action "${action}". Use: init, apply, import, or studio.`);
  return 1;
}
