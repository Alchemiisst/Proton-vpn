#!/usr/bin/env node
/**
 * Builds the Firefox add-on into dist-firefox/.
 *
 * esbuild is used directly (instead of one Vite pass) because the three targets
 * need different module formats:
 *   content.js    -> IIFE, injected into every page
 *   background.js -> ESM, declared with "type": "module" in the manifest
 *   popup/options -> IIFE + extracted CSS for extension pages
 *
 * The manifest and icons are copied verbatim from public/.
 */

import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'dist-firefox');
const publicDir = join(root, 'public');

const SHARED = {
  bundle: true,
  minify: true,
  sourcemap: false,
  target: ['firefox128'],
  legalComments: 'none',
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' },
};

function pageHtml({ title, script, style, body }) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="color-scheme" content="dark" />
    <title>${title}</title>
    <link rel="stylesheet" href="./${style}" />
  </head>
  <body class="${body}">
    <div id="root"></div>
    <script src="./${script}" defer></script>
  </body>
</html>
`;
}

async function ensureFile(path) {
  const info = await stat(path);
  if (!info.isFile() || info.size === 0) {
    throw new Error(`Build produced an empty file: ${path}`);
  }
  return info.size;
}

async function main() {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  console.log('› bundling content script');
  await build({
    ...SHARED,
    entryPoints: [join(root, 'src/content/index.ts')],
    outfile: join(outDir, 'content.js'),
    format: 'iife',
    platform: 'browser',
  });

  console.log('› bundling background script');
  await build({
    ...SHARED,
    entryPoints: [join(root, 'src/background/index.ts')],
    outfile: join(outDir, 'background.js'),
    format: 'esm',
    platform: 'browser',
  });

  console.log('› bundling extension pages');
  await build({
    ...SHARED,
    entryPoints: {
      popup: join(root, 'src/ui/popup/main.tsx'),
      options: join(root, 'src/ui/options/main.tsx'),
    },
    outdir: outDir,
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    loader: { '.png': 'file' },
    assetNames: 'assets/[name]-[hash]',
  });

  console.log('› copying manifest and icons');
  // Only the files the add-on actually ships are copied: public/ also holds the
  // preview workbench photos, which must never end up inside the .xpi.
  await cp(join(publicDir, 'manifest.json'), join(outDir, 'manifest.json'));
  await cp(join(publicDir, 'icons'), join(outDir, 'icons'), { recursive: true });

  await writeFile(
    join(outDir, 'popup.html'),
    pageHtml({ title: 'Aloha Player', script: 'popup.js', style: 'popup.css', body: 'popup-page' }),
    'utf8',
  );
  await writeFile(
    join(outDir, 'options.html'),
    pageHtml({
      title: 'Aloha Player — Settings',
      script: 'options.js',
      style: 'options.css',
      body: 'options-page',
    }),
    'utf8',
  );

  // The popup/options CSS is emitted next to their JS bundles, but esbuild may
  // append a hash if two entries share a name — normalise to the expected files.
  const files = await readdir(outDir);
  for (const expected of ['popup.css', 'options.css']) {
    if (!files.includes(expected)) {
      const fallback = files.find((name) => name.startsWith(expected.replace('.css', '')) && name.endsWith('.css'));
      if (fallback) {
        const css = await readFile(join(outDir, fallback), 'utf8');
        await writeFile(join(outDir, expected), css, 'utf8');
      }
    }
  }

  const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'));
  const required = [
    'background.js',
    'content.js',
    'popup.js',
    'popup.css',
    'popup.html',
    'options.js',
    'options.css',
    'options.html',
    'manifest.json',
    ...[16, 32, 48, 96, 128].map((size) => `icons/icon-${size}.png`),
  ];

  let total = 0;
  for (const file of required) {
    total += await ensureFile(join(outDir, file));
  }

  // Guard rails: a content script must never be emitted as an ES module, and the
  // background script must not be an IIFE (the manifest declares type: module).
  const contentJs = await readFile(join(outDir, 'content.js'), 'utf8');
  if (/^\s*(import|export)\s/m.test(contentJs)) {
    throw new Error('content.js contains ES module syntax; content scripts must be IIFE bundles.');
  }

  console.log(
    `✓ dist-firefox ready — ${manifest.name} v${manifest.version}, ${required.length} required files, ${(
      total / 1024
    ).toFixed(1)} KB`,
  );
}

main().catch((error) => {
  console.error('Build failed:', error);
  process.exitCode = 1;
});
