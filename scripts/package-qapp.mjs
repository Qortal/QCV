#!/usr/bin/env node
/** Builds QCV and zips dist/ (index.html at the root) into release/qcv-qapp.zip, ready to publish as an APP. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const zip = join(root, 'release', 'qcv-qapp.zip');

execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
mkdirSync(dirname(zip), { recursive: true });
rmSync(zip, { force: true });
execFileSync('zip', ['-r', '-X', zip, '.'], { cwd: join(root, 'dist'), stdio: 'inherit' });
console.log(`\nReady to publish: ${zip}`);
