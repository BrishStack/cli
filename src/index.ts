#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { forward, isForwardTarget } from './commands/forward.js';
import { run as runInfo } from './commands/info.js';
import { header, isInteractive } from './env.js';

const HELP = `${header('unified CLI')}

Usage:
  brishstack <command> [options]
  bstack <command> [options]

Commands:
  create [dir]         Scaffold a new BrishStack project
  add [items...]       Add @brishstack/* packages or UI components
  dev                  Start the project: Vite, press or css, with shortcuts
  doctor [--fix]       Inspect project health, versions, and config
  upgrade [--check]    Upgrade @brishstack/* packages in lockstep
  icons [query]        Search the 304 icons and 32 brand logos
  theme [action]       Manage UI themes (init / apply / import / studio)
  info [--json]        Show environment, PM, and installed package info

Commands of the packages in this project:
  ui <args...>         Run bsui (@brishstack/ui)
  css <args...>        Run bscss (@brishstack/css)
  press <args...>      Run bspress (@brishstack/press)
  compile <args...>    Run bsc (@brishstack/compiler)

Global flags:
  -h, --help           Show help
  -v, --version        Show the version
  -y, --yes            Accept defaults without prompting
  --json               JSON output: create, add, dev, doctor, upgrade, icons, theme, info`;

type CommandModule = { run: (argv: string[], cwd?: string) => Promise<number> };

const COMMANDS = {
  create: () => import('./commands/create.js') as Promise<CommandModule>,
  add: () => import('./commands/add.js') as Promise<CommandModule>,
  dev: () => import('./commands/dev.js') as Promise<CommandModule>,
  doctor: () => import('./commands/doctor.js') as Promise<CommandModule>,
  upgrade: () => import('./commands/upgrade.js') as Promise<CommandModule>,
  icons: () => import('./commands/icons.js') as Promise<CommandModule>,
  theme: () => import('./commands/theme.js') as Promise<CommandModule>,
} as const;

type CommandName = keyof typeof COMMANDS | 'info';

/** Dispatch a CLI invocation and return an exit code. */
export async function run(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const [command, ...rest] = argv;

  if (!command) {
    if (!isInteractive()) {
      console.log(HELP);
      return 0;
    }
    p.intro(header('What would you like to do?'));
    const choice = await p.select<CommandName>({
      message: 'Choose a command',
      options: [
        { value: 'create', label: 'Create a project', hint: 'app, minimal, docs, html, library' },
        { value: 'dev', label: 'Start dev hub', hint: 'interactive shortcuts' },
        { value: 'add', label: 'Add package or UI component', hint: 'auto-wire config' },
        { value: 'doctor', label: 'Doctor', hint: 'check versions & config' },
        { value: 'icons', label: 'Search icons', hint: '304 icons + 32 logos' },
        { value: 'theme', label: 'Theme', hint: 'init / apply / import / studio' },
        { value: 'upgrade', label: 'Upgrade packages', hint: 'lockstep @brishstack/*' },
        { value: 'info', label: 'Environment info', hint: 'node, pm, installed versions' },
      ],
    });
    if (p.isCancel(choice)) {
      p.cancel('Cancelled.');
      return 0;
    }
    return run([choice], cwd);
  }

  if (command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return 0;
  }

  if (command === '--version' || command === '-v') {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    console.log(version);
    return 0;
  }

  if (command === 'info') return runInfo(rest, cwd);

  if (isForwardTarget(command)) return forward(command, rest, cwd);

  if (Object.hasOwn(COMMANDS, command)) {
    const mod = await COMMANDS[command as keyof typeof COMMANDS]();
    return mod.run(rest, cwd);
  }

  console.error(`${pc.red('Unknown command:')} ${command}\n\n${HELP}`);
  return 1;
}

const script = process.argv[1];
if (script && existsSync(script) && realpathSync(script) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = await run(process.argv.slice(2));
}
