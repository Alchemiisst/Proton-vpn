import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Vite only serves the live workbench (`npm run dev`).
 * The real extension bundle is produced by scripts/build-extension.mjs with esbuild,
 * because content scripts, background scripts and pages need different module formats.
 */
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5273,
    strictPort: true,
    allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
  },
  build: {
    outDir: 'dist-preview',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: { preview: resolve(import.meta.dirname, 'index.html') },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
