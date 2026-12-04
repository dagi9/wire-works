import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative asset URLs let the production build run from file:// inside Electron.
  base: './',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts']
  },
  build: {
    target: 'es2022',
    sourcemap: true
  },
  server: {
    port: 5173,
    strictPort: true
  }
});