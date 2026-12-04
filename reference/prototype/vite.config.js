import { defineConfig } from 'vite';

export default defineConfig({
  root: './',
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          math: ['mathjs'],
          pdf: ['pdf-lib']
        }
      }
    }
  },
  server: {
    port: 5173,
    strictPort: true
  }
});