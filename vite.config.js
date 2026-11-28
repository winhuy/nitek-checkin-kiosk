import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function nitekCertApiDevPlugin() {
  return {
    name: 'nitek-cert-api-dev',
    configureServer(server) {
      server.middlewares.use('/api/certificates', async (req, res) => {
        try {
          if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
            const chunks = [];
            for await (const chunk of req) {
              chunks.push(chunk);
            }
            const raw = Buffer.concat(chunks).toString('utf8');
            try {
              req.body = raw ? JSON.parse(raw) : {};
            } catch {
              req.body = {};
            }
          }
          const mod = await import(`./api/certificates.js?t=${Date.now()}`);
          await mod.default(req, res);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: err?.message || 'Dev API Error' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  Object.assign(process.env, env);

  return {
    base: process.env.VERCEL ? '/' : './',
    plugins: [react(), nitekCertApiDevPlugin()],
    server: {
      port: 5173,
      // Allow camera access in development
      https: false,
    },
    // Optimize html5-qrcode; exclude onnxruntime-web so WASM dynamic URLs resolve cleanly
    optimizeDeps: {
      include: ['html5-qrcode', '@supabase/supabase-js', 'qrcode.react'],
      exclude: ['onnxruntime-web'],
    },
  };
});
