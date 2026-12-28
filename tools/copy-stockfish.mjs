import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const packageRoot = dirname(require.resolve('stockfish/package.json'));
const source = join(packageRoot, 'bin');
const output = join(root, 'public', 'stockfish');
await mkdir(output, { recursive: true });
for (const name of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  await copyFile(join(source, name), join(output, name));
}
console.log('Prepared the 1.7 MB single-threaded Stockfish engine.');
