import { defineConfig } from 'vite';
import { logo } from './src/logo.js';

// Static build: relative base so index.html + assets work from any folder or zip root.
export default defineConfig({
  base: './',
  // the wordmark is drawn into the page itself, so it is on screen before any script has loaded
  plugins: [{ name: 'boot-logo', transformIndexHtml: (html) => html.replace('<!--logo-->', logo().replaceAll('lg', 'lgb')) }],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('rapier3d-compat')) return 'rapier';
        },
      },
    },
  },
});
