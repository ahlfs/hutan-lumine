/// <reference types="vitest" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ASSET_ROOT = fileURLToPath(new URL('./public/assets', import.meta.url));

// Versi konten untuk seluruh berkas di public/assets. Nama file sprite/audio tidak
// ber-hash, jadi tanpa query versi browser akan memakai salinan lama dari cache.
function hashAssets(): string {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.push(full);
    }
  };
  walk(ASSET_ROOT);
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(ASSET_ROOT, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex').slice(0, 10);
}

export default defineConfig({
  base: './',
  define: {
    __ASSET_VER__: JSON.stringify(hashAssets()),
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
