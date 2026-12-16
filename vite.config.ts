import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const backendPort = Number(process.env.FABLEFRAME_PORT ?? 5174);

export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': `http://127.0.0.1:${backendPort}` },
  },
  build: { outDir: '../dist', emptyOutDir: true },
  test: {
    root: '.',
    setupFiles: ['server/src/testing/setup.ts'],
    exclude: ['e2e/**', 'node_modules/**'],
    include: ['client/src/**/*.test.ts', 'server/src/**/*.test.ts', 'shared/**/*.test.ts'],
  },
});
