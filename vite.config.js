import { defineConfig } from 'vite';

// Static build: relative base so index.html + assets work from any folder or zip root.
export default defineConfig({
  base: './',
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
