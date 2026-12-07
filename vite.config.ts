import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * NVIDIA sends no CORS headers, so a browser page cannot call it directly.
 * The development server (and the preview server) forwards `/api/nvidia` to
 * NVIDIA from the machine - the same way the desktop build proxies the call
 * through the main process.
 */
const nvidiaProxy = {
  '/api/nvidia': {
    target: 'https://integrate.api.nvidia.com',
    changeOrigin: true,
    secure: true,
    rewrite: (path: string) => path.replace(/^\/api\/nvidia/, '')
  }
};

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
    strictPort: true,
    proxy: nvidiaProxy
  },
  preview: {
    proxy: nvidiaProxy
  }
});