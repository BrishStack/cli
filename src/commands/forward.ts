import { type ForwardTarget, KNOWN_CLIS, runTargetCli } from '../resolve.js';

/** Forward a subcommand (`ui`, `css`, `press`, `compile`) to its owning `@brishstack/*` CLI. */
export async function forward(targetName: ForwardTarget, args: string[], cwd: string = process.cwd()): Promise<number> {
  const target = KNOWN_CLIS[targetName];
  return runTargetCli(target, args, { cwd });
}

export function isForwardTarget(name: string): name is ForwardTarget {
  return name in KNOWN_CLIS;
}
