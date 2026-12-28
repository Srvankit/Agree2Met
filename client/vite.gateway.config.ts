import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Copies only Agree2Met Brand Kit v1.0 SVGs and favicons into dist-gateway/
 * (avoids shipping unused pdf.worker.min.mjs on the marketing gateway).
 */
function copyGatewayBrandAssets(): Plugin {
  const publicDir = path.resolve(__dirname, 'public');
  const outDir = path.resolve(__dirname, 'dist-gateway');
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
    name: 'agree2met-copy-gateway-brand-assets',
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
 * Isolated pure marketing gateway build for Netlify Free (client/dist-gateway/).
 * Contains ZERO mock stores, ZERO synthetic demo routes, ZERO auth forms, and ZERO secrets.
 * All real authentication routes link directly to VITE_PUBLIC_BETA_URL (Render same-origin).
 */
export default defineConfig({
  root: path.resolve(__dirname, 'gateway'),
  publicDir: false,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  define: {
    'import.meta.env.VITE_MARKETING_GATEWAY_BUILD': JSON.stringify('true'),
    'import.meta.env.VITE_PUBLIC_DEMO_BUILD': JSON.stringify('false'),
    'import.meta.env.VITE_PUBLIC_BETA_URL': JSON.stringify(
      process.env.VITE_PUBLIC_BETA_URL || 'https://agree2met.onrender.com',
    ),
  },
  plugins: [react(), tailwindcss(), copyGatewayBrandAssets()],
  build: {
    outDir: path.resolve(__dirname, 'dist-gateway'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
});
