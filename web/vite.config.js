import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// DEMO=1 : aperçu autonome. DEMO=essai : mode essai servi par le site à l'adresse /essai/.
const essai = process.env.DEMO === 'essai', demo = essai || process.env.DEMO === '1';
export default defineConfig({
  root: new URL('.', import.meta.url).pathname, base: essai ? '/essai/' : './', plugins: [react()],
  define: { __DEMO__: JSON.stringify(demo), __ESSAI__: JSON.stringify(essai) },
  build: { outDir: essai ? '../dist/essai' : demo ? '../dist-demo' : '../dist', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
