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
    path.join(rootDir, 'src/options.ts'),
  ],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: outDir,
  minify: true,
});

// Content scripts run in classic page script context on Chrome MV3 unless bundled as IIFE
await build({
  entryPoints: [path.join(rootDir, 'src/content.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  outfile: path.join(outDir, 'content.js'),
  allowOverwrite: true,
  minify: true,
});

await fs.cp(path.join(rootDir, 'public'), outDir, { recursive: true });
console.log('[extension] Built complete Universal Manifest V3 bundle -> apps/extension/dist');
