import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
export default defineConfig({
  // The root .env belongs to the server. Do not let NODE_ENV=development there
  // turn a production frontend build into React's development distribution.
  envDir: 'client',
  plugins: [
    react(),
    tailwind(),
    {
      name: 'portal-entry-boundary',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const raw = (req.url ?? '/').split('?')[0];
          let path: string;
          try {
            path = posix.normalize(decodeURIComponent(raw).replaceAll('\\', '/')).toLowerCase();
          } catch {
            res.statusCode = 400;
            return res.end();
          }
          if (
            /(^|\/)portal\.html(?:\/|$)/.test(path) ||
            (/^\/app(?:\/|$)/.test(path) && path !== raw)
          ) {
            res.statusCode = 404;
            return res.end();
          }
          next();
        });
      },
    },
    {
      name: 'portal-release',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html, context) {
          if (context.path !== '/portal.html') return;
          const version = createHash('sha256').update(html).digest('hex');
          return [
            { tag: 'meta', attrs: { name: 'portal-release', content: version }, injectTo: 'head' },
          ];
        },
      },
    },
  ],
  build: {
    outDir: 'dist/client',
    manifest: true,
    rollupOptions: {
      input: { crm: 'index.html', portal: 'portal.html' },
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-dom/client', 'react-router-dom'],
          forms: ['zod', 'react-hook-form', '@hookform/resolvers/zod'],
          query: ['@tanstack/react-query'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3001',
      '/vincular-google': 'http://127.0.0.1:3001',
      // Express owns admission and the built portal, including hashed dependencies.
      '^/(?:app(?:/|\\?|$)|portal\\.html|assets/)': 'http://127.0.0.1:3001',
    },
  },
});
