import { defineConfig } from 'vite';

// base './' lets the build run from any sub-path (GitHub Pages, Abracadelulu subdomain)
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 800 }, // three.js alone is ~600 kB
});
