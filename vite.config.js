import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => mode === 'pages' ? {
  root: fileURLToPath(new URL('./preview/', import.meta.url)),
  base: './',
  build: { outDir: '../pages-dist', emptyOutDir: true },
} : {
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
});
