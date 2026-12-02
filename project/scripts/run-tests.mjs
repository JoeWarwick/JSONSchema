import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const files = [];

function collect(directory) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (/\.(test|spec)\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(file);
  }
}

collect('app');
const selectors = process.argv.slice(2).map((selector) => selector.replaceAll('\\', '/'));
const selectedFiles = selectors.length
  ? files.filter((file) => {
      const normalizedFile = file.replaceAll('\\', '/');
      return selectors.some((selector) =>
        normalizedFile.endsWith(selector) || normalizedFile.endsWith(`/${selector}`));
    })
  : files;

if (selectedFiles.length === 0) {
  throw new Error(`No test files matched: ${selectors.join(', ')}`);
}

const result = spawnSync(process.execPath, [
  '--import', 'tsx',
  '--import', './scripts/test-setup.mjs',
  '--experimental-loader', './scripts/test-loader.mjs',
  '--experimental-test-module-mocks',
  '--test',
  '--test-concurrency=1',
  ...selectedFiles,
], {
  cwd: root,
  env: { ...process.env, NODE_ENV: 'test' },
  stdio: 'inherit',
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
