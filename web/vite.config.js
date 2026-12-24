import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const demo = process.env.DEMO === '1';
export default defineConfig({
  root: new URL('.', import.meta.url).pathname, base: './', plugins: [react()],
  define: { __DEMO__: JSON.stringify(demo) },
  build: { outDir: demo ? '../dist-demo' : '../dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
