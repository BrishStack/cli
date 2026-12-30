import { type ForwardTarget, KNOWN_CLIS, runTargetCli } from '../resolve.js';

/** Hands `ui`, `css`, `press` and `compile` to the command of that package. */
export const forward = (name: ForwardTarget, args: string[], cwd: string = process.cwd()): number =>
  runTargetCli(KNOWN_CLIS[name], args, cwd);

export const isForwardTarget = (name: string): name is ForwardTarget => Object.hasOwn(KNOWN_CLIS, name);
