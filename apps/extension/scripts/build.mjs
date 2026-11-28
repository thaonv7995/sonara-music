import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist');

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

await build({
  entryPoints: [
    path.join(rootDir, 'src/background.ts'),
    path.join(rootDir, 'src/content.ts'),
    path.join(rootDir, 'src/popup.ts'),
  ],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: outDir,
  minify: true,
});

await fs.cp(path.join(rootDir, 'public'), outDir, { recursive: true });
console.log('[extension] Built Universal Manifest V3 bundle -> apps/extension/dist');
