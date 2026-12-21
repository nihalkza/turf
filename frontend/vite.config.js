import { defineConfig } from 'vite';

// Supports root hosting (./) and GitHub Pages repository subpaths (e.g. VITE_BASE_PATH=/territory-thief/)
export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  server: {
    port: 5173,
    host: true
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  }
});
