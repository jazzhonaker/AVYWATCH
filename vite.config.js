import { defineConfig } from 'vite';

// During local development, send /api/avy requests straight to avalanche.org.
export default defineConfig({
  server: {
    proxy: {
      '/api/avy': { target: 'https://api.avalanche.org/v2/public', changeOrigin: true, rewrite: (p) => p.replace(/^\/api\/avy/, '') },
    },
  },
});
