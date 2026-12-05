import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  return {
    plugins: [react()],
    ...(pages ? {
      base: './',
      build: { outDir: 'pages-dist' },
      worker: { format: 'es' },
      resolve: { alias: [
        { find: /^express$/, replacement: path('./browser/router.js') },
        { find: /^\.\/credentials\.js$/, replacement: path('./browser/credentials.js') },
        { find: /^\.\/transport\.js$/, replacement: path('./browser/api.js') },
        { find: /^pdfkit$/, replacement: path('./node_modules/pdfkit/js/pdfkit.standalone.js') },
      ] },
    } : {}),
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: pages ? {} : { '/api': 'http://127.0.0.1:3001' },
    },
  };
});
