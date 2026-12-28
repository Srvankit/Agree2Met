import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Copies only required Agree2Met Brand Kit v1.0 SVGs and icons into dist-beta/
 * (avoids shipping unused pdf.worker.min.mjs in the Public Beta v1.0 bundle).
 */
function copyBetaBrandAssets(): Plugin {
  const publicDir = path.resolve(__dirname, 'public');
  const outDir = path.resolve(__dirname, 'dist-beta');
  const rootFiles = [
    'favicon.svg',
    'favicon.ico',
    'apple-touch-icon.png',
    'icon-192x192.png',
    'icon-512x512.png',
    'icon-maskable-512x512.png',
    'og-image.png',
    'robots.txt',
  ];

  return {
    name: 'agree2met-copy-beta-brand-assets',
    apply: 'build',
    closeBundle() {
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of rootFiles) {
        const src = path.join(publicDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(outDir, file));
        }
      }
      const brandSrc = path.join(publicDir, 'brand');
      const brandDest = path.join(outDir, 'brand');
      if (fs.existsSync(brandSrc)) {
        fs.mkdirSync(brandDest, { recursive: true });
        for (const entry of fs.readdirSync(brandSrc)) {
          const from = path.join(brandSrc, entry);
          if (fs.statSync(from).isFile() && entry.endsWith('.svg')) {
            fs.copyFileSync(from, path.join(brandDest, entry));
          }
        }
      }
    },
  };
}

/**
 * Isolated Public Beta v1.0 real-mode SPA build config.
 * Produces static assets in client/dist-beta/ served same-origin by server/src/beta-app.ts.
 * Zero mock data, zero demo modules, zero signing/AI/reminder/execution routes.
 */
export default defineConfig({
  root: path.resolve(__dirname, 'beta'),
  publicDir: false,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  plugins: [react(), tailwindcss(), copyBetaBrandAssets()],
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
