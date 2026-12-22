import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  // Publicação: RTS_BASE=/prefixo/ para os caminhos baterem com o prefixo real do CloudFront.
  base: process.env.RTS_BASE || './',
  resolve: {
    // libelula-controller.js fica fora de game/ e também precisa da cópia de three deste projeto.
    dedupe: ['three']
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: { allow: [root, path.resolve(root, '..')] }
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1400,
    sourcemap: false
  }
});
