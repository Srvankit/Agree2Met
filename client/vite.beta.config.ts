import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

/**
 * Isolated Public Beta v1.0 real-mode SPA build config.
 * Produces static assets in client/dist-beta/ served same-origin by server/src/beta-app.ts.
 * Zero mock data, zero demo modules, zero signing/AI/reminder/execution routes.
 */
export default defineConfig({
  root: path.resolve(__dirname, 'beta'),
  plugins: [react(), tailwindcss()],
  define: {
    'import.meta.env.VITE_APP_MODE': JSON.stringify('real'),
    'import.meta.env.VITE_PUBLIC_DEMO_BUILD': JSON.stringify('false'),
    'import.meta.env.VITE_API_URL': JSON.stringify(''),
  },
  build: {
    outDir: path.resolve(__dirname, 'dist-beta'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
