import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Dedicated Coura HQ Staff Portal Dev Server (Port 5174)
// Automatically redirects root "/" straight to "/coura-hq" for Bianca, Branham & Patricia
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'hq-root-redirect',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/' || req.url === '') {
            res.writeHead(302, { Location: '/coura-hq' });
            res.end();
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    port: 5174,
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/socket.io': { target: 'http://localhost:4000', ws: true, changeOrigin: true },
    },
  },
});
