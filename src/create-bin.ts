#!/usr/bin/env node
import { run } from './index.js';

process.exitCode = await run(['create', ...process.argv.slice(2)]);
