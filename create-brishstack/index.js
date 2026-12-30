#!/usr/bin/env node
import { run } from '@brishstack/cli/create';

process.exitCode = await run(process.argv.slice(2));
