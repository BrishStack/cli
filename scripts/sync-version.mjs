#!/usr/bin/env node
// `create-brishstack` has the version of the CLI that it starts.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const file = new URL('create-brishstack/package.json', root);
const starter = JSON.parse(readFileSync(file, 'utf8'));
starter.version = version;
starter.dependencies['@brishstack/cli'] = version;
writeFileSync(file, `${JSON.stringify(starter, null, 2)}\n`);
