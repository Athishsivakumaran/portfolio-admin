import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(rootDir, '..');
const rootPostcssDir = resolve(workspaceRoot, 'node_modules/postcss');
const nextPostcssDir = resolve(workspaceRoot, 'node_modules/next/node_modules/postcss');

if (!existsSync(rootPostcssDir) || !existsSync(resolve(workspaceRoot, 'node_modules/next'))) {
  process.exit(0);
}

rmSync(nextPostcssDir, { recursive: true, force: true });
cpSync(rootPostcssDir, nextPostcssDir, { recursive: true });
