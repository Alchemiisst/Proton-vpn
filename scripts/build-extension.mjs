import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as esbuild from 'esbuild';

const root = process.cwd();
const distDir = resolve(root, 'dist');
const outDir = resolve(root, 'dist-firefox');

if (!existsSync(distDir)) {
  throw new Error('Missing dist/ output. Run `vite build` before bundling the Firefox extension.');
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// Copy compiled extension UI assets & public files (excluding preview-only files)
cpSync(distDir, outDir, {
  recursive: true,
  filter: (src) => {
    const base = src.split(/[\\/]/).pop() ?? '';
    return base !== 'index.html' && !base.startsWith('preview-');
  },
});

// Bundle Firefox MV3 Event Page background script as ESM
await esbuild.build({
  entryPoints: [resolve(root, 'src/background/index.ts')],
  bundle: true,
  format: 'esm',
  target: ['firefox140'],
  platform: 'browser',
  minify: true,
  outfile: resolve(outDir, 'background.js'),
});

// Bundle content script (IIFE for classic document_start injection)
await esbuild.build({
  entryPoints: [resolve(root, 'src/content/authRelay.ts')],
  bundle: true,
  format: 'iife',
  target: ['firefox140'],
  platform: 'browser',
  minify: true,
  outfile: resolve(outDir, 'content-auth-relay.js'),
});

const requiredFiles = [
  'manifest.json',
  'background.js',
  'content-auth-relay.js',
  'popup.html',
  'options.html',
  'blocked.html',
  'theme-init.js',
  'rulesets/netshield-ads.json',
  'rulesets/netshield-trackers.json',
  'rulesets/netshield-malware.json',
  'icons/icon-16.png',
  'icons/icon-48.png',
  'icons/icon-128.png',
];

for (const rel of requiredFiles) {
  const full = resolve(outDir, rel);
  if (!existsSync(full) || statSync(full).size === 0) {
    throw new Error(`Extension bundle integrity check failed: missing or empty ${rel}`);
  }
}

console.log(`Built Firefox MV3 extension cleanly at ${outDir}`);
