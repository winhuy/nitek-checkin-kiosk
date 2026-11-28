import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VERCEL ? '/' : './',
  plugins: [react()],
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
});
